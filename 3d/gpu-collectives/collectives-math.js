(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CollectivesMath = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function mulberry32(seed) {
    var a = seed | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Generate deterministic exact binary-representable (multiples of 0.5) shard values
   * so elementwise sums across N ranks suffer zero IEEE-754 rounding drift.
   */
  function generateInitGradients(N, seed) {
    var rng = mulberry32(seed || 20261218);
    var grid = [];
    for (var r = 0; r < N; r++) {
      var row = [];
      for (var k = 0; k < N; k++) {
        // Values in [-2.0, +4.5] in 0.5 steps, never 0.0 so every hop is visible
        var steps = Math.floor(rng() * 14) - 4; // -4..9 -> -2.0..4.5
        if (steps === 0) steps = 2;
        row.push(steps * 0.5);
      }
      grid.push(row);
    }
    return grid;
  }

  function cloneGrid(grid) {
    return grid.map(function (row) { return row.slice(); });
  }

  function cloneStates(states) {
    return states.map(function (row) { return row.slice(); });
  }

  function computeReferenceSum(initGrid) {
    var N = initGrid.length;
    var ref = new Array(N).fill(0);
    for (var r = 0; r < N; r++) {
      for (var k = 0; k < N; k++) {
        ref[k] += initGrid[r][k];
      }
    }
    return ref;
  }

  /**
   * Build deterministic step-by-step collective trace.
   * collective: 'AllReduce' | 'ReduceScatter' | 'AllGather'
   * algorithm:  'Ring' | 'Tree'
   * For AllGather, each rank r starts owning only its local shard r (others = null until gathered).
   */
  function buildCollectiveTrace(opts) {
    var N = opts.N || 8;
    var collective = opts.collective || 'AllReduce';
    var algorithm = opts.algorithm || 'Ring';
    var seed = opts.seed || 20261218;
    var initRaw = generateInitGradients(N, seed);
    var refSum = computeReferenceSum(initRaw);

    // For AllGather, starting state is each rank holding only its own shard r
    var startGrid = [];
    var startStates = [];
    for (var r = 0; r < N; r++) {
      var row = [];
      var stRow = [];
      for (var k = 0; k < N; k++) {
        if (collective === 'AllGather') {
          row.push(k === r ? initRaw[r][k] : null);
          stRow.push(k === r ? 'final' : 'empty');
        } else {
          row.push(initRaw[r][k]);
          stRow.push('local');
        }
      }
      startGrid.push(row);
      startStates.push(stRow);
    }

    var steps = [];
    steps.push({
      round: 0,
      phase: 'Init',
      label: collective === 'AllGather'
        ? 'Initial state: each GPU holds 1 unique shard (rank r owns shard r)'
        : 'Initial state: every GPU holds all ' + N + ' local gradient shards',
      buffers: cloneGrid(startGrid),
      states: cloneStates(startStates),
      transfers: []
    });

    var cur = cloneGrid(startGrid);
    var curSt = cloneStates(startStates);

    if (algorithm === 'Ring') {
      var doRS = (collective === 'AllReduce' || collective === 'ReduceScatter');
      var doAG = (collective === 'AllReduce' || collective === 'AllGather');

      if (doRS) {
        for (var t = 0; t < N - 1; t++) {
          var nextGrid = cloneGrid(cur);
          var nextSt = cloneStates(curSt);
          var transfers = [];
          for (var rank = 0; rank < N; rank++) {
            var toRank = (rank + 1) % N;
            var shardIdx = (rank - 1 - t + 2 * N) % N;
            var sendVal = cur[rank][shardIdx];
            var beforeDest = cur[toRank][shardIdx];
            var afterDest = beforeDest + sendVal;
            nextGrid[toRank][shardIdx] = afterDest;
            var isComplete = (t === N - 2);
            nextSt[toRank][shardIdx] = isComplete ? 'reduced' : 'partial';
            transfers.push({
              id: 't' + (t + 1) + '-r' + rank + '-s' + shardIdx,
              round: t + 1,
              phase: 'ReduceScatter',
              shardIdx: shardIdx,
              fromRank: rank,
              toRank: toRank,
              value: sendVal,
              beforeDest: beforeDest,
              afterDest: afterDest,
              op: 'add',
              isCompleteShard: isComplete,
              reason: 'ReduceScatter step ' + (t + 1) + '/' + (N - 1) + ': Rank ' + rank +
                ' forwards partial sum of shard s' + shardIdx + ' to clockwise neighbor Rank ' + toRank +
                (isComplete ? ', completing the full N-rank sum on Rank ' + toRank + '.' : ' for accumulation.')
            });
          }
          cur = nextGrid;
          curSt = nextSt;
          steps.push({
            round: steps.length,
            phase: 'ReduceScatter',
            label: 'ReduceScatter round ' + (t + 1) + ' of ' + (N - 1) +
              (t === N - 2 ? ' (each rank r now owns complete sum of shard s' + 'r)' : ''),
            buffers: cloneGrid(cur),
            states: cloneStates(curSt),
            transfers: transfers
          });
        }
      }

      if (doAG) {
        for (var u = 0; u < N - 1; u++) {
          var nextGridAg = cloneGrid(cur);
          var nextStAg = cloneStates(curSt);
          var transfersAg = [];
          for (var rankAg = 0; rankAg < N; rankAg++) {
            var toRankAg = (rankAg + 1) % N;
            var shardIdxAg = (rankAg - u + N) % N;
            var sendValAg = cur[rankAg][shardIdxAg];
            var beforeDestAg = cur[toRankAg][shardIdxAg];
            nextGridAg[toRankAg][shardIdxAg] = sendValAg;
            nextStAg[toRankAg][shardIdxAg] = 'final';
            if (u === 0) {
              nextStAg[rankAg][shardIdxAg] = 'final';
            }
            transfersAg.push({
              id: 't' + (steps.length) + '-r' + rankAg + '-s' + shardIdxAg,
              round: steps.length,
              phase: 'AllGather',
              shardIdx: shardIdxAg,
              fromRank: rankAg,
              toRank: toRankAg,
              value: sendValAg,
              beforeDest: beforeDestAg,
              afterDest: sendValAg,
              op: 'copy',
              isCompleteShard: true,
              reason: 'AllGather step ' + (u + 1) + '/' + (N - 1) + ': Rank ' + rankAg +
                ' broadcasts finalized shard s' + shardIdxAg + ' to Rank ' + toRankAg +
                ', overwriting Rank ' + toRankAg + '\'s local slot without arithmetic.'
            });
          }
          cur = nextGridAg;
          curSt = nextStAg;
          steps.push({
            round: steps.length,
            phase: 'AllGather',
            label: 'AllGather round ' + (u + 1) + ' of ' + (N - 1) + ' (copying completed shards around the ring)',
            buffers: cloneGrid(cur),
            states: cloneStates(curSt),
            transfers: transfersAg
          });
        }
      }
    } else {
      // Tree (Binomial / Halving-Doubling Tree, depth h = log2(N))
      var h = Math.round(Math.log(N) / Math.LN2);
      // Note: ReduceScatter & AllGather on Tree:
      // For AllReduce: h UpReduce rounds to Rank 0, then h DownBroadcast rounds from Rank 0.
      // For ReduceScatter (Tree): UpReduce to Rank 0 followed by DownScatter of owned shards;
      // For AllGather (Tree): UpGather to Rank 0 followed by DownBroadcast of all shards.
      // We expose exact tree edges clearly for each collective!
      if (collective === 'AllReduce') {
        for (var d = 0; d < h; d++) {
          var stride = 1 << d;
          var group = stride << 1;
          var nextUp = cloneGrid(cur);
          var nextUpSt = cloneStates(curSt);
          var transfersUp = [];
          for (var parent = 0; parent < N; parent += group) {
            var child = parent + stride;
            for (var sIdx = 0; sIdx < N; sIdx++) {
              var val = cur[child][sIdx];
              var prev = cur[parent][sIdx];
              var sumVal = prev + val;
              nextUp[parent][sIdx] = sumVal;
              nextUpSt[parent][sIdx] = (d === h - 1 && parent === 0) ? 'reduced' : 'partial';
              transfersUp.push({
                id: 'up-d' + d + '-r' + child + '-s' + sIdx,
                round: steps.length,
                phase: 'UpReduce',
                shardIdx: sIdx,
                fromRank: child,
                toRank: parent,
                value: val,
                beforeDest: prev,
                afterDest: sumVal,
                op: 'add',
                isCompleteShard: (d === h - 1 && parent === 0),
                reason: 'Tree Up-Reduce level ' + (d + 1) + '/' + h + ': Rank ' + child +
                  ' sends accumulated shard s' + sIdx + ' up to parent Rank ' + parent + '.'
              });
            }
          }
          cur = nextUp;
          curSt = nextUpSt;
          steps.push({
            round: steps.length,
            phase: 'UpReduce',
            label: 'Tree Up-Reduce level ' + (d + 1) + ' of ' + h + ' (stride ' + stride + ')',
            buffers: cloneGrid(cur),
            states: cloneStates(curSt),
            transfers: transfersUp
          });
        }
        for (var dDown = h - 1; dDown >= 0; dDown--) {
          var strideD = 1 << dDown;
          var groupD = strideD << 1;
          var nextDown = cloneGrid(cur);
          var nextDownSt = cloneStates(curSt);
          var transfersDown = [];
          for (var parentD = 0; parentD < N; parentD += groupD) {
            var childD = parentD + strideD;
            nextDownSt[parentD] = nextDownSt[parentD].map(function () { return 'final'; });
            for (var sIdxD = 0; sIdxD < N; sIdxD++) {
              var valD = cur[parentD][sIdxD];
              var prevD = cur[childD][sIdxD];
              nextDown[childD][sIdxD] = valD;
              nextDownSt[childD][sIdxD] = 'final';
              transfersDown.push({
                id: 'dn-d' + dDown + '-r' + parentD + '-s' + sIdxD,
                round: steps.length,
                phase: 'DownBroadcast',
                shardIdx: sIdxD,
                fromRank: parentD,
                toRank: childD,
                value: valD,
                beforeDest: prevD,
                afterDest: valD,
                op: 'copy',
                isCompleteShard: true,
                reason: 'Tree Down-Broadcast level ' + (h - dDown) + '/' + h + ': parent Rank ' + parentD +
                  ' broadcasts finalized shard s' + sIdxD + ' to Rank ' + childD + '.'
              });
            }
          }
          cur = nextDown;
          curSt = nextDownSt;
          steps.push({
            round: steps.length,
            phase: 'DownBroadcast',
            label: 'Tree Down-Broadcast level ' + (h - dDown) + ' of ' + h + ' (stride ' + strideD + ')',
            buffers: cloneGrid(cur),
            states: cloneStates(curSt),
            transfers: transfersDown
          });
        }
      } else if (collective === 'ReduceScatter') {
        // UpReduce to Rank 0, then scatter shard r down to rank r
        for (var dRs = 0; dRs < h; dRs++) {
          var strideRs = 1 << dRs;
          var groupRs = strideRs << 1;
          var nextUpRs = cloneGrid(cur);
          var nextUpStRs = cloneStates(curSt);
          var transfersUpRs = [];
          for (var pRs = 0; pRs < N; pRs += groupRs) {
            var cRs = pRs + strideRs;
            for (var sRs = 0; sRs < N; sRs++) {
              var vRs = cur[cRs][sRs];
              var prevRs = cur[pRs][sRs];
              nextUpRs[pRs][sRs] = prevRs + vRs;
              nextUpStRs[pRs][sRs] = (dRs === h - 1 && pRs === 0) ? 'reduced' : 'partial';
              transfersUpRs.push({
                id: 'trs-up-' + dRs + '-' + cRs + '-' + sRs,
                round: steps.length,
                phase: 'UpReduce',
                shardIdx: sRs,
                fromRank: cRs,
                toRank: pRs,
                value: vRs,
                beforeDest: prevRs,
                afterDest: prevRs + vRs,
                op: 'add',
                isCompleteShard: (dRs === h - 1 && pRs === 0),
                reason: 'Tree Up-Reduce level ' + (dRs + 1) + '/' + h + ': Rank ' + cRs + ' sends shard s' + sRs + ' to parent Rank ' + pRs + '.'
              });
            }
          }
          cur = nextUpRs;
          curSt = nextUpStRs;
          steps.push({
            round: steps.length,
            phase: 'UpReduce',
            label: 'Tree Up-Reduce level ' + (dRs + 1) + ' of ' + h,
            buffers: cloneGrid(cur),
            states: cloneStates(curSt),
            transfers: transfersUpRs
          });
        }
        for (var dSc = h - 1; dSc >= 0; dSc--) {
          var strideSc = 1 << dSc;
          var groupSc = strideSc << 1;
          var nextSc = cloneGrid(cur);
          var nextScSt = cloneStates(curSt);
          var transfersSc = [];
          for (var pSc = 0; pSc < N; pSc += groupSc) {
            var cSc = pSc + strideSc;
            nextScSt[pSc][pSc] = 'reduced';
            // Send subtree shards [cSc .. pSc + groupSc - 1]
            for (var sSc = cSc; sSc < pSc + groupSc; sSc++) {
              var vSc = cur[pSc][sSc];
              var prevSc = cur[cSc][sSc];
              nextSc[cSc][sSc] = vSc;
              nextScSt[cSc][sSc] = (sSc === cSc || dSc === 0) ? 'reduced' : 'partial';
              transfersSc.push({
                id: 'trs-sc-' + dSc + '-' + pSc + '-' + sSc,
                round: steps.length,
                phase: 'DownScatter',
                shardIdx: sSc,
                fromRank: pSc,
                toRank: cSc,
                value: vSc,
                beforeDest: prevSc,
                afterDest: vSc,
                op: 'copy',
                isCompleteShard: true,
                reason: 'Tree Scatter level ' + (h - dSc) + '/' + h + ': Rank ' + pSc + ' forwards reduced shard s' + sSc + ' down to Rank ' + cSc + '.'
              });
            }
          }
          cur = nextSc;
          curSt = nextScSt;
          steps.push({
            round: steps.length,
            phase: 'DownScatter',
            label: 'Tree Down-Scatter level ' + (h - dSc) + ' of ' + h,
            buffers: cloneGrid(cur),
            states: cloneStates(curSt),
            transfers: transfersSc
          });
        }
      } else {
        // Tree AllGather: up-gather into Rank 0, then down-broadcast
        for (var dAg = 0; dAg < h; dAg++) {
          var strideAg = 1 << dAg;
          var groupAg = strideAg << 1;
          var nextAgUp = cloneGrid(cur);
          var nextAgSt = cloneStates(curSt);
          var transfersAgUp = [];
          for (var pAg = 0; pAg < N; pAg += groupAg) {
            var cAg = pAg + strideAg;
            for (var sAg = cAg; sAg < pAg + groupAg; sAg++) {
              var vAg = cur[cAg][sAg];
              nextAgUp[pAg][sAg] = vAg;
              nextAgSt[pAg][sAg] = 'final';
              transfersAgUp.push({
                id: 'tag-up-' + dAg + '-' + cAg + '-' + sAg,
                round: steps.length,
                phase: 'UpGather',
                shardIdx: sAg,
                fromRank: cAg,
                toRank: pAg,
                value: vAg,
                beforeDest: cur[pAg][sAg],
                afterDest: vAg,
                op: 'copy',
                isCompleteShard: true,
                reason: 'Tree Up-Gather level ' + (dAg + 1) + '/' + h + ': Rank ' + cAg + ' sends shard s' + sAg + ' up to Rank ' + pAg + '.'
              });
            }
          }
          cur = nextAgUp;
          curSt = nextAgSt;
          steps.push({
            round: steps.length,
            phase: 'UpGather',
            label: 'Tree Up-Gather level ' + (dAg + 1) + ' of ' + h,
            buffers: cloneGrid(cur),
            states: cloneStates(curSt),
            transfers: transfersAgUp
          });
        }
        for (var dAgDn = h - 1; dAgDn >= 0; dAgDn--) {
          var strideAgDn = 1 << dAgDn;
          var groupAgDn = strideAgDn << 1;
          var nextAgDn = cloneGrid(cur);
          var nextAgDnSt = cloneStates(curSt);
          var transfersAgDn = [];
          for (var pAgDn = 0; pAgDn < N; pAgDn += groupAgDn) {
            var cAgDn = pAgDn + strideAgDn;
            for (var sAgDn = 0; sAgDn < N; sAgDn++) {
              if (cur[cAgDn][sAgDn] === cur[pAgDn][sAgDn]) continue;
              var vAgDn = cur[pAgDn][sAgDn];
              nextAgDn[cAgDn][sAgDn] = vAgDn;
              nextAgDnSt[cAgDn][sAgDn] = 'final';
              transfersAgDn.push({
                id: 'tag-dn-' + dAgDn + '-' + pAgDn + '-' + sAgDn,
                round: steps.length,
                phase: 'DownBroadcast',
                shardIdx: sAgDn,
                fromRank: pAgDn,
                toRank: cAgDn,
                value: vAgDn,
                beforeDest: cur[cAgDn][sAgDn],
                afterDest: vAgDn,
                op: 'copy',
                isCompleteShard: true,
                reason: 'Tree Down-Broadcast level ' + (h - dAgDn) + '/' + h + ': Rank ' + pAgDn + ' broadcasts shard s' + sAgDn + ' to Rank ' + cAgDn + '.'
              });
            }
          }
          cur = nextAgDn;
          curSt = nextAgDnSt;
          steps.push({
            round: steps.length,
            phase: 'DownBroadcast',
            label: 'Tree Down-Broadcast level ' + (h - dAgDn) + ' of ' + h,
            buffers: cloneGrid(cur),
            states: cloneStates(curSt),
            transfers: transfersAgDn
          });
        }
      }
    }

    // Verification assertion against exact reference
    var finalStep = steps[steps.length - 1];
    var maxErr = 0;
    for (var rr = 0; rr < N; rr++) {
      if (collective === 'AllReduce') {
        for (var kk = 0; kk < N; kk++) {
          var err = Math.abs(finalStep.buffers[rr][kk] - refSum[kk]);
          if (err > maxErr) maxErr = err;
        }
      } else if (collective === 'ReduceScatter') {
        var errRs = Math.abs(finalStep.buffers[rr][rr] - refSum[rr]);
        if (errRs > maxErr) maxErr = errRs;
      } else if (collective === 'AllGather') {
        for (var kAg = 0; kAg < N; kAg++) {
          var errAg = Math.abs(finalStep.buffers[rr][kAg] - initRaw[kAg][kAg]);
          if (errAg > maxErr) maxErr = errAg;
        }
      }
    }

    return {
      N: N,
      collective: collective,
      algorithm: algorithm,
      initRaw: initRaw,
      refSum: refSum,
      steps: steps,
      totalRounds: steps.length - 1,
      verified: maxErr === 0,
      maxErr: maxErr
    };
  }

  /**
   * Hockney alpha-beta cost model for Collectives.
   * S_bytes: total message payload in bytes (e.g. MB * 1e6 or MiB * 1024^2 - using decimal MB/GB consistent with networking specs: 1 GB/s = 1e9 B/s, 1 MB = 1e6 B, 1 KB = 1e3 B; or explicit MiB/MB).
   * Using standard SI decimal networking units (1 GB/s = 1e9 B/s, 1 MB = 1e6 B, 1 KB = 1e3 B) consistently everywhere!
   */
  function collectiveCostModel(params) {
    var N = params.N;
    var S_bytes = params.S_bytes;
    var alpha_us = params.alpha_us;
    var B_GBs = params.B_GBs;
    var collective = params.collective || 'AllReduce';
    var algorithm = params.algorithm || 'Ring';

    var B_Bps = B_GBs * 1e9;
    var alpha_s = alpha_us * 1e-6;
    var h = Math.log(N) / Math.LN2;

    var ringRounds = collective === 'AllReduce' ? 2 * (N - 1) : (N - 1);
    var ringFactor = collective === 'AllReduce' ? 2 * ((N - 1) / N) : ((N - 1) / N);
    var ringBytesPerRank = ringFactor * S_bytes;
    var ringAlphaMs = ringRounds * alpha_s * 1000;
    var ringBwMs = (ringBytesPerRank / B_Bps) * 1000;
    var ringTotalMs = ringAlphaMs + ringBwMs;

    // Binomial / unpipelined binary tree: 2 * log2(N) steps (or log2(N) for RS/AG? Up+Down = 2*log2(N))
    // Double Binary Tree (NCCL pipelined): latency 2*log2(N)*alpha, bandwidth ~ 2*(S/B) for AllReduce (1*(S/B) for RS/AG)
    var treeRounds = 2 * h;
    var treeFactor = collective === 'AllReduce' ? 2 : 1; // Double Binary Tree pipelined bandwidth term
    var treeBytesPerRank = treeFactor * S_bytes;
    var treeAlphaMs = treeRounds * alpha_s * 1000;
    var treeBwMs = (treeBytesPerRank / B_Bps) * 1000;
    var treeTotalMs = treeAlphaMs + treeBwMs;

    // Naive Rank-0 Hub AllReduce: N-1 receives + N-1 broadcasts = 2*(N-1) full-message transfers through Rank 0
    var hubBytesRoot = 2 * (N - 1) * S_bytes;
    var hubTimeMs = (2 * alpha_s + hubBytesRoot / B_Bps) * 1000;

    var activeMs = algorithm === 'Ring' ? ringTotalMs : treeTotalMs;
    var algbw_GBs = (S_bytes / 1e9) / (activeMs / 1000);
    var busbwFactor = collective === 'AllReduce' ? 2 * ((N - 1) / N) : ((N - 1) / N);
    var busbw_GBs = algbw_GBs * busbwFactor;

    return {
      N: N,
      S_bytes: S_bytes,
      ringRounds: ringRounds,
      ringBytesPerRank: ringBytesPerRank,
      ringAlphaMs: ringAlphaMs,
      ringBwMs: ringBwMs,
      ringTotalMs: ringTotalMs,
      treeRounds: treeRounds,
      treeBytesPerRank: treeBytesPerRank,
      treeAlphaMs: treeAlphaMs,
      treeBwMs: treeBwMs,
      treeTotalMs: treeTotalMs,
      hubBytesRoot: hubBytesRoot,
      hubTimeMs: hubTimeMs,
      activeMs: activeMs,
      algbw_GBs: algbw_GBs,
      busbw_GBs: busbw_GBs,
      winner: ringTotalMs <= treeTotalMs ? 'Ring' : 'Tree'
    };
  }

  /**
   * Simulation 2: Multi-Node Topology & Bottleneck Calculator.
   */
  function evaluateTopology(opts) {
    var scope = opts.scope || 'cross-node'; // 'intra-node' (8 GPUs) | 'cross-node' (16 GPUs)
    var msgBytes = opts.msgBytes || 64e3;
    var algo = opts.algo || 'Ring'; // 'Ring' | 'Tree'
    var workload = opts.workload || 'AllReduce'; // 'AllReduce' | 'TP'
    var rdma = opts.rdma !== false;
    var alphaIntraUs = opts.alphaIntraUs != null ? opts.alphaIntraUs : 1.5;
    var alphaInterUs = opts.alphaInterUs != null ? opts.alphaInterUs : 8.0;

    var nvlinkB = 900; // GB/s aggregate NVLink/NVSwitch per GPU (illustrative Hopper-class spec)
    var rawNicB = 50;  // GB/s (400 Gb/s NDR InfiniBand single port)
    var effectiveNicB = rdma ? rawNicB : rawNicB * 0.45; // CPU host bounce penalty cuts effective BW & adds staging latency
    var extraHopUs = rdma ? 0 : 12.0;

    var N = scope === 'intra-node' ? 8 : 16;
    var effectiveB = scope === 'intra-node' ? nvlinkB : effectiveNicB;
    var effectiveAlpha = scope === 'intra-node' ? alphaIntraUs : (alphaInterUs + extraHopUs);

    var model = collectiveCostModel({
      N: N,
      S_bytes: msgBytes,
      alpha_us: effectiveAlpha,
      B_GBs: effectiveB,
      collective: 'AllReduce',
      algorithm: algo
    });

    // For TP workload: 2 AllReduces per layer x 80 layers = 160 AllReduces per forward pass (illustrative 70B scale)
    var numOps = workload === 'TP' ? 160 : 1;
    var totalStepCommMs = model.activeMs * numOps;
    var alphaShare = algo === 'Ring'
      ? (model.ringAlphaMs / Math.max(1e-9, model.ringTotalMs))
      : (model.treeAlphaMs / Math.max(1e-9, model.treeTotalMs));

    var bottleneck = 'nvswitch';
    var bottleneckLabel = 'NVSwitch Intra-Node Fabric (900 GB/s)';
    var warning = '';

    if (scope === 'cross-node' && !rdma) {
      bottleneck = 'pcie-bounce';
      bottleneckLabel = 'Host DRAM Bounce Buffer (PCIe + CPU copy)';
      warning = 'GPUDirect RDMA is disabled: NIC stages tensors through CPU host memory, inflating latency (+12 us/hop) and cutting effective NIC throughput to ' + effectiveNicB.toFixed(1) + ' GB/s.';
    } else if (alphaShare > 0.65) {
      bottleneck = 'alpha-latency';
      bottleneckLabel = 'Per-Hop Latency (' + (algo === 'Ring' ? model.ringRounds : model.treeRounds) + ' sequential steps x alpha)';
      warning = algo === 'Ring'
        ? 'Latency-bound regime: ' + (alphaShare * 100).toFixed(1) + '% of time is pure alpha handshakes (' + model.ringRounds + ' Ring hops). Tree cuts steps to ' + model.treeRounds + ' and is ' + (model.ringTotalMs / model.treeTotalMs).toFixed(2) + 'x faster.'
        : 'Small-message regime: ' + (alphaShare * 100).toFixed(1) + '% of time is alpha latency even with O(log N) Tree hops.';
    } else if (scope === 'cross-node') {
      bottleneck = 'nic';
      bottleneckLabel = 'Inter-Node IB/RoCE NIC (' + effectiveNicB.toFixed(0) + ' GB/s, 18x slower than NVLink)';
      if (workload === 'TP') {
        warning = 'Cross-node Tensor Parallelism runs 160 synchronous AllReduces across the ' + effectiveNicB.toFixed(0) + ' GB/s NIC, adding ' + totalStepCommMs.toFixed(1) + ' ms of exposed interconnect stall.';
      } else {
        warning = 'Bandwidth-bound across the inter-node NIC (' + effectiveNicB.toFixed(0) + ' GB/s): intra-node NVLink sits 94% idle waiting on the network bridge.';
      }
    } else if (workload === 'TP') {
      bottleneck = 'nvswitch';
      bottleneckLabel = 'NVSwitch Intra-Node Fabric (900 GB/s)';
      warning = 'Healthy placement: TP stays inside the 8-GPU NVSwitch domain (160 ops in ' + totalStepCommMs.toFixed(2) + ' ms vs ' + (collectiveCostModel({ N: 16, S_bytes: msgBytes, alpha_us: alphaInterUs, B_GBs: rawNicB, collective: 'AllReduce', algorithm: algo }).activeMs * 160).toFixed(1) + ' ms cross-node).';
    }

    return {
      scope: scope,
      N: N,
      msgBytes: msgBytes,
      algo: algo,
      workload: workload,
      rdma: rdma,
      nvlinkB: nvlinkB,
      effectiveNicB: effectiveNicB,
      effectiveB: effectiveB,
      effectiveAlpha: effectiveAlpha,
      ringMs: model.ringTotalMs,
      treeMs: model.treeTotalMs,
      activeOpMs: model.activeMs,
      totalStepCommMs: totalStepCommMs,
      alphaSharePct: alphaShare * 100,
      bottleneck: bottleneck,
      bottleneckLabel: bottleneckLabel,
      warning: warning,
      numOps: numOps
    };
  }

  /**
   * Simulation 3: Parallelism Comm Timeline & GPipe Bubble.
   */
  function buildParallelTimeline(opts) {
    var mode = opts.mode || 'DDP'; // 'DDP' | 'FSDP' | 'TP' | 'PP' | 'CP' | 'EP'
    var p = opts.p || 4;
    var m = opts.m || 8;
    var overlapPct = opts.overlapPct != null ? opts.overlapPct : 75;
    var epSkew = opts.epSkew != null ? opts.epSkew : 1.8;
    var crossNode = !!opts.crossNode;

    var bubbleFrac = (p - 1) / (m + p - 1);
    var rows = [];
    var totalTime = 100;
    var exposedCommMs = 0;
    var computeMs = 0;
    var summary = '';
    var formulaText = '';

    if (mode === 'DDP') {
      // 4 backward buckets; first 3 overlapped, last bucket exposed tail
      var bwdComp = 60;
      var fwdComp = 30;
      var bucketComm = 18;
      var ov = overlapPct / 100;
      var exposedTail = Math.max(3, bucketComm * (1 - ov * 0.72));
      totalTime = fwdComp + bwdComp + exposedTail;
      computeMs = fwdComp + bwdComp;
      exposedCommMs = exposedTail;
      rows = [
        {
          label: 'Compute Stream',
          segs: [
            { x: 0, w: fwdComp - 1, text: 'Fwd', kind: 'comp' },
            { x: fwdComp, w: bwdComp, text: 'Backward', kind: 'comp' }
          ]
        },
        {
          label: 'NCCL AllReduce',
          segs: [
            { x: fwdComp + 6, w: 16, text: 'AR b0', kind: 'comm' },
            { x: fwdComp + 24, w: 16, text: 'AR b1', kind: 'comm' },
            { x: fwdComp + 42, w: 16, text: 'AR b2', kind: 'comm' },
            { x: fwdComp + bwdComp, w: exposedTail, text: 'Tail', kind: 'bad' }
          ]
        }
      ];
      summary = 'DDP buckets backward gradients into AllReduce rings while earlier layers still compute backward; only the final bucket tail (' + exposedTail.toFixed(1) + ' ms) blocks optimizer.step().';
      formulaText = 'Comm volume = 2((N-1)/N)M = 1.75M (N=8) · Exposed tail = ' + exposedTail.toFixed(1) + ' ms';
    } else if (mode === 'FSDP') {
      // FSDP/ZeRO-3: AllGather prefetched in Fwd & Bwd + ReduceScatter grads in Bwd
      var fwd = 36;
      var bwd = 60;
      var exposed = Math.max(4, 24 * (1 - overlapPct / 100));
      var lead = 4;
      totalTime = lead + fwd + bwd + exposed;
      computeMs = fwd + bwd;
      exposedCommMs = exposed;
      rows = [
        {
          label: 'Compute Stream',
          segs: [
            { x: lead, w: fwd - 1, text: 'Fwd', kind: 'comp' },
            { x: lead + fwd, w: bwd, text: 'Backward', kind: 'comp' }
          ]
        },
        {
          label: 'AllGather',
          segs: [
            { x: 0, w: 16, text: 'AG 0', kind: 'comm' },
            { x: 18, w: 16, text: 'AG 1', kind: 'comm' },
            { x: lead + fwd, w: 20, text: 'AG Bwd', kind: 'comm' }
          ]
        },
        {
          label: 'ReduceScatter',
          segs: [
            { x: lead + fwd + 16, w: 20, text: 'RS 0', kind: 'comm' },
            { x: lead + fwd + 38, w: 20, text: 'RS 1', kind: 'comm' },
            { x: lead + fwd + bwd, w: exposed, text: 'Tail', kind: 'bad' }
          ]
        }
      ];
      summary = 'FSDP / ZeRO-3 trades 1.5x collective bytes (AllGather weights in Fwd + Bwd, ReduceScatter grads in Bwd) to shrink per-GPU weight/grad/optimizer state by N.';
      formulaText = 'FSDP comm = 3((N-1)/N)M = 1.5x DDP · Prefetch overlap = ' + overlapPct + '% · Exposed = ' + exposed.toFixed(1) + ' ms';
    } else if (mode === 'TP') {
      // TP: 2 blocking AllReduces per layer on critical path
      var arCost = crossNode ? 28 : 5;
      var compBlk = 12;
      var x = 0;
      var compSegs = [];
      var commSegs = [];
      for (var l = 0; l < 3; l++) {
        compSegs.push({ x: x, w: compBlk, text: 'Attn/MLP L' + l, kind: 'comp' });
        x += compBlk;
        commSegs.push({ x: x, w: arCost, text: '2x TP AR', kind: crossNode ? 'bad' : 'warn' });
        x += arCost;
      }
      totalTime = x;
      computeMs = 3 * compBlk;
      exposedCommMs = 3 * arCost;
      rows = [
        { label: 'Layer Compute', segs: compSegs },
        { label: 'TP AllReduce', segs: commSegs }
      ];
      summary = crossNode
        ? 'Cross-node TP stalls every layer on the 50 GB/s NIC: exposed AllReduces consume ' + ((exposedCommMs / totalTime) * 100).toFixed(0) + '% of step time!'
        : 'Intra-node TP runs 2 blocking AllReduces per transformer layer over 900 GB/s NVSwitch; still strictly sequential with compute.';
      formulaText = 'TP overhead = ' + exposedCommMs + ' ms / ' + totalTime + ' ms = ' + ((exposedCommMs / totalTime) * 100).toFixed(1) + '% exposed comm';
    } else if (mode === 'PP') {
      // Balanced GPipe schedule: p stages, m microbatches, unit time per microbatch F=1, B=2 (or equal F=B=1 for standard GPipe bubble formula (p-1)/(m+p-1))
      // Using balanced GPipe formula where Fwd + Bwd slot duration per microbatch = 1 unit each across p stages -> total slots = m + p - 1 per pass!
      var slotW = 8;
      var totalSlots = m + p - 1;
      totalTime = totalSlots * slotW;
      computeMs = m * slotW;
      exposedCommMs = (p - 1) * slotW;
      for (var st = 0; st < p; st++) {
        var segs = [];
        if (st > 0) {
          segs.push({ x: 0, w: st * slotW, text: 'Idle', kind: 'bubble' });
        }
        for (var mb = 0; mb < m; mb++) {
          segs.push({ x: (st + mb) * slotW, w: slotW - 0.6, text: 'm' + mb, kind: 'comp' });
        }
        if (st < p - 1) {
          segs.push({ x: (st + m) * slotW, w: (p - 1 - st) * slotW, text: 'Bubble', kind: 'bubble' });
        }
        rows.push({ label: 'Stage P' + st, segs: segs });
      }
      summary = 'GPipe with p=' + p + ' stages and m=' + m + ' microbatches leaves (p-1)/(m+p-1) = ' + (bubbleFrac * 100).toFixed(2) + '% pipeline idle bubble (P2P Send/Recv sits between stages).';
      formulaText = 'GPipe Bubble = (p - 1) / (m + p - 1) = (' + p + ' - 1) / (' + m + ' + ' + p + ' - 1) = ' + (p - 1) + '/' + (m + p - 1) + ' = ' + (bubbleFrac * 100).toFixed(2) + '%';
    } else if (mode === 'CP') {
      // Context Parallelism (Ring Attention): P2P K/V ring blocks overlapped with FlashAttention block compute
      var blkW = 20;
      var kvTransfer = crossNode ? 26 : 14;
      var tail = Math.max(0, kvTransfer - blkW);
      totalTime = 4 * Math.max(blkW, kvTransfer);
      computeMs = 4 * blkW;
      exposedCommMs = 4 * tail;
      rows = [
        {
          label: 'FlashAttn Block',
          segs: [0, 1, 2, 3].map(function (i) {
            var stX = i * Math.max(blkW, kvTransfer);
            return { x: stX, w: blkW - 1, text: 'Q*KV' + i, kind: 'comp' };
          })
        },
        {
          label: 'Ring P2P K/V',
          segs: [0, 1, 2].map(function (i) {
            var stX = i * Math.max(blkW, kvTransfer) + 2;
            return { x: stX, w: kvTransfer, text: 'Send KV', kind: tail > 0 ? 'bad' : 'comm' };
          })
        }
      ];
      summary = tail > 0
        ? 'When K/V block transfer (' + kvTransfer + ' ms) exceeds local attention compute (' + blkW + ' ms), Ring Attention stalls by ' + tail + ' ms per step.'
        : 'Ring Attention hides K/V ring P2P transfers (' + kvTransfer + ' ms) completely behind FlashAttention block compute (' + blkW + ' ms).';
      formulaText = 'CP Step = max(T_attn_blk, T_kv_send) = max(' + blkW + ', ' + kvTransfer + ') ms · Exposed = ' + exposedCommMs + ' ms';
    } else {
      // EP (Expert Parallelism): All-to-All dispatch -> Skewed Expert Compute -> All-to-All combine
      var disp = 12;
      var baseComp = 22;
      var hotComp = baseComp * epSkew;
      var comb = 12;
      totalTime = disp + hotComp + comb;
      computeMs = baseComp;
      exposedCommMs = disp + comb + (hotComp - baseComp);
      rows = [
        {
          label: 'GPU 0 (12 tok)',
          segs: [
            { x: 0, w: disp, text: 'All2All', kind: 'comm' },
            { x: disp, w: baseComp * 0.6, text: 'Expert', kind: 'comp' },
            { x: disp + baseComp * 0.6, w: hotComp - baseComp * 0.6, text: 'Wait straggler', kind: 'bubble' },
            { x: disp + hotComp, w: comb, text: 'All2All', kind: 'comm' }
          ]
        },
        {
          label: 'GPU 1 (Hot)',
          segs: [
            { x: 0, w: disp, text: 'All2All', kind: 'comm' },
            { x: disp, w: hotComp, text: 'Expert (' + epSkew.toFixed(1) + 'x load)', kind: 'bad' },
            { x: disp + hotComp, w: comb, text: 'All2All', kind: 'comm' }
          ]
        }
      ];
      summary = 'Expert Parallelism runs two blocking All-to-All rounds per MoE layer; the hottest expert GPU (' + epSkew.toFixed(1) + 'x tokens) forces all other GPUs to wait before Combine.';
      formulaText = 'EP step = T_dispatch (' + disp + ') + ' + epSkew.toFixed(1) + 'x T_expert (' + hotComp.toFixed(1) + ') + T_combine (' + comb + ') = ' + totalTime.toFixed(1) + ' ms';
    }

    return {
      mode: mode,
      rows: rows,
      totalTime: totalTime,
      computeMs: computeMs,
      exposedCommMs: exposedCommMs,
      bubbleFrac: bubbleFrac,
      summary: summary,
      formulaText: formulaText
    };
  }

  /**
   * Chapter 9: Strong vs Weak Scaling Efficiency Calculator.
   */
  function scalingEfficiency(opts) {
    var N = opts.N || 8;
    var singleGpuCompMs = opts.singleGpuCompMs || 160;
    var gradMB = opts.gradMB || 1200; // e.g. 1.2 GB grads
    var overlapPct = opts.overlapPct != null ? opts.overlapPct : 70;
    var intraB = 900;
    var interB = 50;
    var B = N <= 8 ? intraB : interB;
    var alphaUs = N <= 8 ? 1.5 : 8.0;
    var algo = opts.algo || 'Ring';

    // Strong scaling: global batch fixed, compute per GPU ~ singleGpuCompMs / N (plus small kernel overhead)
    var compMs = singleGpuCompMs / N + 1.5;
    var comm = collectiveCostModel({
      N: N,
      S_bytes: gradMB * 1e6,
      alpha_us: alphaUs,
      B_GBs: B,
      collective: 'AllReduce',
      algorithm: algo
    });
    var rawCommMs = comm.activeMs;
    var exposedCommMs = Math.max(0, rawCommMs - compMs * (overlapPct / 100));
    var stepMs = compMs + exposedCommMs;
    var efficiency = compMs / stepMs;
    var speedup = (singleGpuCompMs / stepMs);

    return {
      N: N,
      B_GBs: B,
      alphaUs: alphaUs,
      compMs: compMs,
      rawCommMs: rawCommMs,
      exposedCommMs: exposedCommMs,
      stepMs: stepMs,
      efficiencyPct: efficiency * 100,
      speedup: speedup,
      crossNode: N > 8
    };
  }

  return {
    mulberry32: mulberry32,
    generateInitGradients: generateInitGradients,
    computeReferenceSum: computeReferenceSum,
    buildCollectiveTrace: buildCollectiveTrace,
    collectiveCostModel: collectiveCostModel,
    evaluateTopology: evaluateTopology,
    buildParallelTimeline: buildParallelTimeline,
    scalingEfficiency: scalingEfficiency
  };
}));
