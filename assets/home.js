(function () {
  'use strict';

  /* ==================== SEARCH SYNONYMS & MATCHING ==================== */

  const SYN = {
    'kv': ['kv cache', 'pagedattention', 'prefix caching', 'gqa', 'mqa', 'mha', 'attention'],
    'cache': ['kv cache', 'pagedattention', 'prefix caching'],
    'batch': ['continuous batching', 'in-flight batching', 'static batching', 'scheduler'],
    'batching': ['continuous batching', 'in-flight batching', 'scheduler', 'batch'],
    'rag': ['retrieval', 'bm25', 'hnsw', 'rerank', 'chunk', 'embedding', 'hybrid'],
    'retrieval': ['rag', 'bm25', 'hnsw', 'rerank', 'hybrid search'],
    'vector': ['embedding', 'hnsw', 'ann', 'cosine', 'turboquant', 'retrieval'],
    'search': ['rag', 'bm25', 'hnsw', 'inverted index', 'hybrid'],
    'quant': ['quantization', 'fp8', 'fp4', 'nvfp4', 'mxfp4', 'int4', 'int8', 'bitnet', 'ternary'],
    'quantization': ['quant', 'fp8', 'nvfp4', 'mxfp4', 'bitnet', 'turboquant', 'marlin'],
    'fp8': ['quantization', 'kv cache', 'dtype', 'precision'],
    'fp4': ['nvfp4', 'mxfp4', 'quantization'],
    'gpu': ['sm', 'warp', 'hbm', 'cuda', 'nvlink', 'tensor core', 'vram', 'memory'],
    'cuda': ['gpu', 'kernel', 'ptx', 'sass', 'stream', 'cuda graph', 'warp'],
    'memory': ['vram', 'hbm', 'sram', 'kv cache', 'pagedattention', 'budget', 'preemption'],
    'vram': ['gpu memory', 'memory', 'vllm', 'weights', 'kv cache'],
    'vllm': ['pagedattention', 'scheduler', 'preemption', 'profile run', 'model chooser'],
    'train': ['training', 'pretraining', 'sft', 'rlhf', 'dpo', 'grpo', 'backprop', 'zero', 'fsdp'],
    'training': ['train', 'pretraining', 'sft', 'rlhf', 'dpo', 'grpo', 'ddp', 'pipeline', 'backprop'],
    'rl': ['rlhf', 'ppo', 'dpo', 'grpo', 'reward'],
    'fine': ['sft', 'lora', 'qlora', 'fine-tuning'],
    'finetune': ['sft', 'lora', 'qlora', 'fine-tuning'],
    'load': ['load testing', 'p99', 'tail latency', 'littles law', 'goodput', 'rps', 'hpa'],
    'latency': ['ttft', 'itl', 'tpot', 'p99', 'tail latency', 'goodput'],
    'throughput': ['batching', 'goodput', 'tokens per second', 'tps'],
    'parallel': ['tensor parallelism', 'pipeline parallelism', 'data parallelism', 'sequence parallelism', 'all-reduce', 'nccl'],
    'parallelism': ['tp', 'pp', 'dp', 'sp', 'zero', 'fsdp', 'all-reduce'],
    'distributed': ['ddp', 'fsdp', 'zero', 'all-reduce', 'nccl', 'ray', 'slurm', 'kubeflow'],
    'attention': ['mha', 'gqa', 'mqa', 'mla', 'flashattention', 'rope', 'self-attention', 'kv cache'],
    'position': ['rope', 'rotary', 'positional encoding'],
    'speculative': ['draft model', 'speculative decoding', 'assisted generation'],
    'rules': ['rules of ml', 'skew', 'freshness', 'pipeline', 'holdout'],
    'skew': ['training-serving skew', 'leakage', 'importance weighting'],
    'llm': ['inference', 'training', 'serving', 'transformer'],
    'transformer': ['attention', 'prefill', 'decode', 'nanogpt', '3d'],
    'prefill': ['decode', 'chunked prefill', 'ttft', 'gemm'],
    'decode': ['prefill', 'itl', 'tpot', 'gemv', 'memory-bound'],
    'backprop': ['gradient', 'nanogpt', 'backward'],
    'ml': ['classical-ml', 'regression', 'classification', 'trees', 'boosting', 'rules of ml'],
    'regression': ['linear regression', 'logistic regression', 'lasso', 'ridge', 'mse', 'gradient descent'],
    'linear': ['linear regression', 'ridge', 'lasso', 'least squares'],
    'logistic': ['logistic regression', 'sigmoid', 'log loss', 'softmax', 'cross-entropy'],
    'classification': ['logistic regression', 'decision trees', 'gradient boosting', 'roc', 'auc', 'confusion matrix', 'threshold'],
    'tree': ['decision trees', 'random forest', 'gini', 'entropy', 'gradient boosting'],
    'trees': ['decision trees', 'random forest', 'gradient boosting', 'xgboost'],
    'forest': ['random forest', 'bagging', 'decision trees'],
    'boosting': ['gradient boosting', 'xgboost', 'lightgbm', 'catboost', 'gbdt'],
    'xgboost': ['gradient boosting', 'lightgbm', 'catboost'],
    'lightgbm': ['gradient boosting', 'xgboost', 'catboost'],
    'catboost': ['gradient boosting', 'xgboost', 'lightgbm'],
    'split': ['splits', 'validation', 'time split', 'k-fold', 'leakage'],
    'overfit': ['overfitting', 'underfitting', 'regularization', 'validation'],
    'leakage': ['data leakage', 'time split', 'validation', 'skew'],
    'validation': ['splits', 'cross-validation', 'k-fold', 'overfitting', 'leakage'],
    'metric': ['metrics', 'precision', 'recall', 'f1', 'roc', 'auc', 'confusion matrix'],
    'metrics': ['metric', 'precision', 'recall', 'f1', 'roc', 'auc', 'threshold', 'imbalance'],
    'roc': ['auc', 'precision-recall', 'threshold', 'metrics'],
    'auc': ['roc', 'precision-recall', 'metrics'],
    'imbalance': ['class imbalance', 'precision', 'recall', 'cost-sensitive', 'threshold'],
    'feature': ['features', 'encoding', 'scaling', 'imputation', 'feature engineering'],
    'features': ['feature', 'scaling', 'one-hot', 'target encoding', 'imputation', 'transform'],
    'forecast': ['forecasting', 'time series', 'lag', 'backtest', 'rolling', 'wape'],
    'forecasting': ['forecast', 'time series', 'backtest', 'lag', 'rolling origin', 'prediction interval'],
    'timeseries': ['forecasting', 'time series split', 'lag', 'rolling mean'],
    'shap': ['explainability', 'shapley values', 'attribution', 'waterfall'],
    'calibration': ['reliability diagram', 'brier score', 'platt scaling', 'isotonic', 'ece'],
    'ranking': ['learning to rank', 'ndcg', 'mrr', 'lambdamart'],
    '3d': ['three.js', 'webgl', 'transformer', 'matmul', 'kv cache']
  };

  const norm = (s) => (s || '').toLowerCase()
    .replace(/[`'".,():;!?/\\—–-]+/g, ' ')
    .replace(/\s+/g, ' ').trim();

  const expandTerms = (raw) => {
    const q = norm(raw);
    if (!q) return { q: '', toks: [], groups: [] };
    const toks = q.split(' ').filter(Boolean);
    const groups = toks.map(t => [t].concat(SYN[t] || []));
    return { q, toks, groups };
  };

  const matchText = (hay, parsed) => {
    if (!parsed.q) return true;
    const n = norm(hay);
    return parsed.groups.every(alts => alts.some(a => n.includes(a)));
  };

  const esc = (s) => String(s || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const snip = (text, toks, radius) => {
    if (!text) return '';
    const r = radius || 70;
    const lower = text.toLowerCase();
    let at = -1;
    for (let i = 0; i < toks.length; i++) {
      const j = lower.indexOf(toks[i]);
      if (j >= 0 && (at < 0 || j < at)) at = j;
    }
    if (at < 0) return text.length > 2 * r ? text.slice(0, 2 * r).trimEnd() + '...' : text;
    const a = Math.max(0, at - r), b = Math.min(text.length, at + r + 35);
    return (a > 0 ? '...' : '') + text.slice(a, b).trim() + (b < text.length ? '...' : '');
  };

  const hl = (text, toks) => {
    const str = String(text || '');
    const clean = (toks || []).filter(Boolean).slice().sort((a, b) => b.length - a.length);
    if (!clean.length) return esc(str);
    const pattern = clean.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const re = new RegExp('(' + pattern + ')', 'ig');
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(str)) !== null) {
      if (m.index > last) out += esc(str.slice(last, m.index));
      out += '<mark class="hl">' + esc(m[0]) + '</mark>';
      last = re.lastIndex;
      if (m[0].length === 0) re.lastIndex++;
    }
    if (last < str.length) out += esc(str.slice(last));
    return out;
  };

  const scoreIndexEntry = (entry, parsed) => {
    const nHead = norm(entry.heading), nText = norm(entry.text);
    const nTags = norm((entry.tags || []).join(' ') + ' ' + (entry.keywords || []).join(' '));
    let s = 0;
    for (let i = 0; i < parsed.groups.length; i++) {
      const alts = parsed.groups[i];
      let best = 0;
      for (let k = 0; k < alts.length; k++) {
        const a = alts[k];
        const w = k === 0 ? 1 : 0.65;
        if (nHead.includes(a)) best = Math.max(best, (nHead.startsWith(a) ? 14 : 10) * w);
        else if (nTags.includes(a)) best = Math.max(best, 7 * w);
        else if (nText.includes(a)) best = Math.max(best, 4 * w);
      }
      if (!best) return 0;
      s += best;
    }
    if (entry.type === 'section') s += 1.5;
    return s;
  };

  const hashStr = (str) => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  /* ==================== RICHER TOPIC ILLUSTRATIONS ==================== */

  const C = {
    accent: 'var(--site-accent)',
    accentSoft: 'var(--site-accent-soft)',
    ink: 'var(--site-ink)',
    muted: 'var(--site-muted)',
    line: 'var(--site-line)',
    surface: 'var(--site-surface)',
    surface2: 'var(--site-surface-2)',
    g0: 'var(--hm-g0)',
    g1: 'var(--hm-g1)',
    g2: 'var(--hm-g2)',
    g3: 'var(--hm-g3)',
    cyan: 'var(--hm-cyan)',
    blue: 'var(--hm-blue)',
    ok: 'var(--hm-ok)',
    lAccent: 'var(--hm-lbl-accent)'
  };

  function pickMotifKey(item, sectionId) {
    const p = (item.path || '').toLowerCase();
    const t = (item.title || '').toLowerCase();
    const tags = (item.tags || []).concat(item.keywords || []).join(' ').toLowerCase();
    const all = p + ' ' + t + ' ' + tags;

    if (sectionId === 'sites') {
      if (p.includes('designed-to-scale')) return 'site-sysdesign';
      if (p.includes('protocol-explorer')) return 'site-protocols';
      if (p.includes('electronics-101')) return 'site-electronics';
      if (p.includes('learn-arduino')) return 'site-arduino';
      if (p.includes('roverkit')) return 'site-rover';
      if (p.includes('byte-sized-algorithms')) return 'site-algos';
      return 'lattice';
    }

    if (p.includes('3d/transformer')) return '3d-transformer';
    if (p.includes('3d/matmul')) return '3d-matmul';
    if (p.includes('3d/kv-cache')) return '3d-kv';
    if (p.includes('3d/gpu-collectives')) return 'gpu-collectives';
    if (p.includes('/rope')) return 'rope';
    if (p.includes('attention-transformer')) return 'attention';
    if (p.includes('nanogpt')) return 'backprop';
    if (p.includes('llm-training')) return 'training-stack';
    if (p.includes('rules-of-ml')) return 'rules-ml';
    if (p.includes('vllm-model-chooser')) return 'vram-budget';
    if (p.includes('llm-serving')) return 'serving-pool';
    if (p.includes('llm-inference')) return 'inference-flow';
    if (p.includes('vllm-memory')) return 'paged-kv';
    if (p.includes('inference-engine')) return 'speculative';
    if (p.includes('continuous-batching')) return 'batching';
    if (p.includes('kv-cache')) return 'kv-pair';
    if (p.includes('rag-visualized')) return 'rag-hnsw';
    if (p.includes('vector-indexes-visualized')) return 'vector-hnsw';
    if (p.includes('online-experiments-visualized')) return 'ab-experiment';
    if (p.includes('streaming-features-visualized')) return 'streaming-features';
    if (p.includes('agent-guardrails-access-visualized')) return 'agent-guardrails';
    if (p.includes('agent-memory-visualized')) return 'agent-memory';
    if (p.includes('agent-checkpointing-visualized')) return 'agent-checkpoint';
    if (p.includes('agent-tools-skills-visualized')) return 'agent-tools';
    if (p.includes('data-access-for-agents-visualized')) return 'agent-data-access';
    if (p.includes('agent-context-management-visualized')) return 'agent-context';
    if (p.includes('agent-evals-observability-visualized')) return 'agent-evals';
    if (p.includes('investigation-agent')) return 'agent-investigation';
    if (p.includes('banking-qa-chatbot')) return 'agent-banking-qa';
    if (p.includes('agentic-ai-visualized')) return 'agents';
    if (p.includes('number-formats')) return 'bitfield';
    if (p.includes('additive-inference')) return 'ternary';
    if (p.includes('turbo-quant')) return 'voronoi';
    if (p.includes('load-testing')) return 'load-tail';
    if (p.includes('gpu-stack')) return 'gpu-warp';
    if (p.includes('linear-regression')) return 'cml-linear';
    if (p.includes('logistic-regression')) return 'cml-logistic';
    if (p.includes('decision-trees')) return 'cml-tree';
    if (p.includes('gradient-boosting')) return 'cml-boost';
    if (p.includes('validation')) return 'cml-val';
    if (p.includes('metrics')) return 'cml-roc';
    if (p.includes('features')) return 'cml-feat';
    if (p.includes('forecasting')) return 'cml-forecast';
    if (p.includes('calibration')) return 'cml-cal';
    if (p.includes('ranking')) return 'cml-rank';
    if (p.includes('tuning-ensembles')) return 'cml-tune';
    if (p.includes('explainability')) return 'cml-shap';
    if (p.includes('losses')) return 'cml-loss';
    if (p.includes('papers/subword-bpe')) return 'paper-bpe';
    if (p.includes('papers/chain-of-thought')) return 'paper-cot';
    if (p.includes('image-recommendation')) return 'two-tower';
    if (p.includes('interactive.html') || all.includes('frontier')) return 'frontier-plot';
    if (all.includes('evals')) return 'radar-bars';
    if (sectionId === 'interview') return 'interview-cards';
    if (all.includes('agent')) return 'agents';
    if (all.includes('pricing') || all.includes('cost') || all.includes('benchmarks')) return 'frontier-plot';
    if (all.includes('tailscale') || all.includes('self-hosting')) return 'mesh';
    if (all.includes('3d')) return '3d-matmul';
    if (all.includes('kv cache') || all.includes('kv-cache')) return 'paged-kv';
    if (all.includes('quant') || all.includes('fp8') || all.includes('fp4')) return 'bitfield';
    if (all.includes('gpu') || all.includes('cuda')) return 'gpu-warp';
    if (all.includes('rag') || all.includes('retrieval') || all.includes('hnsw')) return 'rag-hnsw';
    if (all.includes('attention')) return 'attention';
    if (all.includes('training') || all.includes('rlhf')) return 'training-stack';
    if (all.includes('inference') || all.includes('serving')) return 'inference-flow';
    if (Array.isArray(item.topics) && item.topics[0] === 'classical') return 'cml-linear';
    return 'lattice';
  }

  // fit: 'slice' fills the box and may crop; 'meet' keeps the whole drawing at any card width
  function svgEl(viewBox, cls, inner, fit = 'slice') {
    return `<svg class="${cls}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid ${fit}" fill="none" aria-hidden="true">${inner}</svg>`;
  }

  // Subtle backdrop dot/grid pattern + glow blob to give every header card visual depth
  function cardBg(accentColor, seed) {
    const cx = 56 + (seed % 140);
    const cy = 22 + (seed % 48);
    return `
      <circle cx="${cx}" cy="${cy}" r="58" fill="${accentColor}" opacity="0.14"/>
      <circle cx="${250 - (seed % 80)}" cy="78" r="44" fill="${C.g2}" opacity="0.09"/>
    `;
  }

  function isoBox(x, y, w, h, d, topCol, leftCol, rightCol, strokeCol) {
    const dx = w * 0.52, dy = w * 0.24;
    const tx = x, ty = y;
    return `
      <polygon points="${tx},${ty} ${tx + dx},${ty + dy} ${tx},${ty + dy * 2} ${tx - dx},${ty + dy}" fill="${topCol}" stroke="${strokeCol}" stroke-width="1.3" stroke-linejoin="round"/>
      <polygon points="${tx - dx},${ty + dy} ${tx},${ty + dy * 2} ${tx},${ty + dy * 2 + d} ${tx - dx},${ty + dy + d}" fill="${leftCol}" stroke="${strokeCol}" stroke-width="1.3" stroke-linejoin="round"/>
      <polygon points="${tx + dx},${ty + dy} ${tx},${ty + dy * 2} ${tx},${ty + dy * 2 + d} ${tx + dx},${ty + dy + d}" fill="${rightCol}" stroke="${strokeCol}" stroke-width="1.3" stroke-linejoin="round"/>
    `;
  }

  function buildIllustration(item, sectionId, thumbMode) {
    const key = pickMotifKey(item, sectionId);
    const h = hashStr((item.path || '') + '|' + (item.title || ''));
    const jitter = (n) => ((h >> (n * 3)) & 7) - 3.5;
    if (thumbMode) return buildThumbSvg(key, h, jitter);
    return buildBannerSvg(key, h, jitter);
  }

  function buildBannerSvg(key, h, j) {
    const vb = '0 0 280 96';
    const cls = 'card-art-svg';

    switch (key) {
      case 'paper-bpe':  // letter tiles, two of them merged into one piece
        return svgEl('0 19 280 52', cls, cardBg(C.accent, h) + `
          ${[0, 1, 2].map(i => `<rect x="${32 + i * 30}" y="26" width="24" height="16" rx="4" fill="${C.surface}" stroke="${C.line}" stroke-width="1.5"/>`).join('')}
          <rect class="il-pulse" x="122" y="26" width="54" height="16" rx="4" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2"/>
          <path d="M135 51 L149 44 L163 51" stroke="${C.accent}" stroke-width="2" fill="none"/>
          <rect x="124" y="51" width="22" height="13" rx="3" fill="${C.surface}" stroke="${C.line}" stroke-width="1.5"/>
          <rect x="152" y="51" width="22" height="13" rx="3" fill="${C.surface}" stroke="${C.line}" stroke-width="1.5"/>
          <rect x="182" y="26" width="24" height="16" rx="4" fill="${C.surface}" stroke="${C.line}" stroke-width="1.5"/>
        `, 'meet');

      case 'paper-cot':  // steps climbing to the answer
        return svgEl('0 19 280 52', cls, cardBg(C.cyan, h) + `
          ${[0, 1, 2].map(i => `<rect x="${36 + i * 50}" y="${51 - i * 9}" width="44" height="12" rx="4" fill="${C.cyan}" fill-opacity="${0.25 + i * 0.2}" stroke="${C.cyan}" stroke-width="1.6"/>`).join('')}
          <path d="M58 49 Q83 34 108 40 M108 40 Q133 25 158 31" stroke="${C.accent}" stroke-width="2" stroke-dasharray="4 3" fill="none"/>
          <circle class="il-pulse" cx="199" cy="35" r="8.5" fill="${C.g3}" fill-opacity="0.45" stroke="${C.g3}" stroke-width="2"/>
        `, 'meet');

      case '3d-transformer':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          ${isoBox(82, 48, 72, 20, 10, C.accentSoft, C.surface, C.surface2, C.accent)}
          <g class="il-rise">
            ${isoBox(82, 29, 72, 20, 10, C.blue, C.accent, C.surface2, C.blue)}
          </g>
          <g class="il-move">
            ${isoBox(82, 10, 72, 20, 10, C.cyan, C.accentSoft, C.blue, C.cyan)}
          </g>
          <path d="M148 54 C182 14, 212 18, 240 46" stroke="${C.g0}" stroke-width="2.2" stroke-linecap="round"/>
          <path d="M148 36 C176 20, 204 24, 224 46" stroke="${C.cyan}" stroke-width="1.8" stroke-dasharray="4 3"/>
          <rect x="170" y="58" width="22" height="14" rx="4" fill="${C.g0}" fill-opacity="0.88"/>
          <rect x="197" y="58" width="22" height="14" rx="4" fill="${C.g1}" fill-opacity="0.88"/>
          <rect class="il-pulse" x="224" y="58" width="24" height="14" rx="4" fill="${C.g3}" stroke="${C.ok}" stroke-width="1.3"/>
        `);

      case '3d-matmul':
        return svgEl(vb, cls, cardBg(C.blue, h) + `
          <g stroke-linejoin="round" stroke-width="1.5">
            <polygon points="88,16 138,32 88,48 38,32" fill="${C.accent}" fill-opacity="0.24" stroke="${C.accent}"/>
            <polygon points="38,32 88,48 88,82 38,66" fill="${C.blue}" fill-opacity="0.34" stroke="${C.blue}"/>
            <polygon points="138,32 88,48 88,82 138,66" fill="${C.g1}" fill-opacity="0.34" stroke="${C.g1}"/>
            <polygon class="il-move" points="56,26 106,42 106,76 56,60" fill="${C.g3}" fill-opacity="0.45" stroke="${C.g3}" stroke-width="1.8"/>
          </g>
          <g transform="translate(166, 22)">
            ${[0, 1, 2].map(r => [0, 1, 2, 3].map(c => {
              const col = r === 1 && c === 2 ? C.g3 : (c === 2 ? C.accent : C.blue);
              const op = r === 1 && c === 2 ? 0.95 : (c === 2 ? 0.55 : 0.25);
              return `<rect class="${r === 1 && c === 2 ? 'il-pulse' : ''}" x="${c * 19}" y="${r * 19}" width="15" height="15" rx="3.5" fill="${col}" fill-opacity="${op}" stroke="${col}"/>`;
            }).join('')).join('')}
          </g>
        `);

      case '3d-kv':
        return svgEl(vb, cls, cardBg(C.cyan, h) + `
          <g>
            ${isoBox(56, 24, 44, 16, 40, C.cyan, C.surface, C.accentSoft, C.cyan)}
            ${isoBox(102, 24, 44, 16, 40, C.g2, C.surface, C.surface2, C.g2)}
          </g>
          <path d="M138 50 H164" stroke="${C.accent}" stroke-width="2" stroke-dasharray="3 2"/>
          <g class="il-move" transform="translate(172, 20)">
            <rect x="0" y="0" width="24" height="24" rx="5" fill="${C.cyan}" fill-opacity="0.65" stroke="${C.cyan}" stroke-width="1.4"/>
            <rect x="29" y="0" width="24" height="24" rx="5" fill="${C.g3}" fill-opacity="0.65" stroke="${C.g3}" stroke-width="1.4"/>
            <rect x="58" y="0" width="24" height="24" rx="5" fill="${C.g1}" fill-opacity="0.65" stroke="${C.g1}" stroke-width="1.4"/>
            <rect x="0" y="29" width="24" height="24" rx="5" fill="${C.g2}" fill-opacity="0.65" stroke="${C.g2}" stroke-width="1.4"/>
            <rect class="il-pulse" x="29" y="29" width="24" height="24" rx="5" fill="${C.accent}" fill-opacity="0.82" stroke="${C.accent}" stroke-width="1.6"/>
            <rect x="58" y="29" width="24" height="24" rx="5" fill="${C.surface}" stroke="${C.line}" stroke-dasharray="3 2"/>
          </g>
        `);

      case 'rope':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <circle cx="62" cy="48" r="32" fill="${C.accentSoft}" fill-opacity="0.55" stroke="${C.accent}" stroke-width="1.4"/>
          <circle cx="62" cy="48" r="19" fill="${C.surface}" fill-opacity="0.7" stroke="${C.line}" stroke-dasharray="3 3"/>
          <g class="il-spin">
            <line x1="62" y1="48" x2="88" y2="30" stroke="${C.accent}" stroke-width="2.6" stroke-linecap="round"/>
            <circle cx="88" cy="30" r="4.5" fill="${C.accent}"/>
            <line x1="62" y1="48" x2="77" y2="62" stroke="${C.cyan}" stroke-width="2.2" stroke-linecap="round"/>
            <circle cx="77" cy="62" r="4" fill="${C.cyan}"/>
          </g>
          <circle cx="144" cy="48" r="28" fill="${C.g0}" fill-opacity="0.16" stroke="${C.g0}" stroke-width="1.4"/>
          <g class="il-spin">
            <line x1="144" y1="48" x2="128" y2="26" stroke="${C.g0}" stroke-width="2.6" stroke-linecap="round"/>
            <circle cx="128" cy="26" r="4.5" fill="${C.g0}"/>
          </g>
          <path d="M188 64 Q208 20 228 48 T264 36" stroke="${C.g3}" stroke-width="2.6" stroke-linecap="round"/>
          <circle class="il-pulse" cx="228" cy="48" r="4.5" fill="${C.g3}"/>
        `);

      case 'attention':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <rect x="22" y="64" width="28" height="16" rx="4" fill="${C.surface}" stroke="${C.blue}" stroke-width="1.4"/>
          <rect x="56" y="64" width="28" height="16" rx="4" fill="${C.surface}" stroke="${C.blue}" stroke-width="1.4"/>
          <rect x="90" y="64" width="28" height="16" rx="4" fill="${C.accent}" stroke="${C.accent}" stroke-width="1.4"/>
          <rect x="124" y="64" width="28" height="16" rx="4" fill="${C.surface}" stroke="${C.cyan}" stroke-width="1.4"/>
          <path d="M36 64 Q70 14 104 64" stroke="${C.accent}" stroke-width="2.4" opacity="0.9"/>
          <path d="M70 64 Q87 28 104 64" stroke="${C.cyan}" stroke-width="2" opacity="0.85"/>
          <path d="M104 64 Q121 32 138 64" stroke="${C.g0}" stroke-width="2" opacity="0.8"/>
          <circle class="il-pulse" cx="104" cy="64" r="4.5" fill="${C.g0}"/>
          <g transform="translate(174, 18)">
            ${[0, 1, 2, 3].map(r => [0, 1, 2, 3].map(c => {
              const op = r === c ? 0.92 : ((r + c) % 2 === 0 ? 0.5 : 0.16);
              return `<rect x="${c * 20}" y="${r * 16}" width="16" height="12" rx="3" fill="${r === c ? C.accent : C.cyan}" fill-opacity="${op}"/>`;
            }).join('')).join('')}
          </g>
        `);

      case 'backprop':
        return svgEl(vb, cls, cardBg(C.g0, h) + `
          <path d="M34 30 L96 48 L158 28 L224 48 L158 68 L96 48 L34 68" stroke="${C.line}" stroke-width="2"/>
          <path class="il-move" d="M220 22 C180 6, 128 6, 94 24" stroke="${C.g0}" stroke-width="2.4" stroke-dasharray="5 3" stroke-linecap="round"/>
          <polygon class="il-move" points="92,19 86,28 97,27" fill="${C.g0}"/>
          <circle cx="34" cy="30" r="8" fill="${C.blue}" fill-opacity="0.85"/>
          <circle cx="34" cy="68" r="8" fill="${C.blue}" fill-opacity="0.85"/>
          <circle cx="96" cy="48" r="10" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2.4"/>
          <circle cx="158" cy="28" r="8.5" fill="${C.g3}" fill-opacity="0.9"/>
          <circle cx="158" cy="68" r="8.5" fill="${C.g3}" fill-opacity="0.9"/>
          <circle class="il-pulse" cx="224" cy="48" r="11" fill="${C.g0}" fill-opacity="0.32" stroke="${C.g0}" stroke-width="2.4"/>
        `);

      case 'training-stack':
        return svgEl(vb, cls, cardBg(C.g1, h) + `
          <path d="M18 76 L18 22 L156 76 Z" fill="${C.accent}" fill-opacity="0.1"/>
          <path d="M20 74 C48 70, 56 26, 92 22 C122 18, 134 52, 166 28" stroke="${C.accent}" stroke-width="2.8" stroke-linecap="round"/>
          <circle cx="48" cy="60" r="5" fill="${C.g1}"/>
          <circle cx="92" cy="22" r="5.5" fill="${C.accent}"/>
          <circle class="il-pulse" cx="166" cy="28" r="6" fill="${C.g3}"/>
          <g transform="translate(188, 18)">
            <rect x="0" y="0" width="26" height="24" rx="5" fill="${C.accent}" fill-opacity="0.72"/>
            <rect x="34" y="0" width="26" height="24" rx="5" fill="${C.blue}" fill-opacity="0.72"/>
            <rect x="0" y="32" width="26" height="24" rx="5" fill="${C.g3}" fill-opacity="0.72"/>
            <rect x="34" y="32" width="26" height="24" rx="5" fill="${C.g1}" fill-opacity="0.72"/>
            <line x1="26" y1="12" x2="34" y2="12" stroke="${C.ink}" stroke-width="1.8"/>
            <line x1="26" y1="44" x2="34" y2="44" stroke="${C.ink}" stroke-width="1.8"/>
            <line x1="13" y1="24" x2="13" y2="32" stroke="${C.ink}" stroke-width="1.8"/>
            <line x1="47" y1="24" x2="47" y2="32" stroke="${C.ink}" stroke-width="1.8"/>
          </g>
        `);

      case 'rules-ml':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <rect x="20" y="20" width="44" height="20" rx="6" fill="${C.blue}" fill-opacity="0.28" stroke="${C.blue}" stroke-width="1.5"/>
          <rect x="78" y="20" width="44" height="20" rx="6" fill="${C.accent}" fill-opacity="0.3" stroke="${C.accent}" stroke-width="1.5"/>
          <rect x="20" y="54" width="44" height="20" rx="6" fill="${C.blue}" fill-opacity="0.28" stroke="${C.blue}" stroke-width="1.5"/>
          <rect x="78" y="54" width="44" height="20" rx="6" fill="${C.accent}" fill-opacity="0.3" stroke="${C.accent}" stroke-width="1.5"/>
          <path d="M64 30 H78 M64 64 H78 M122 30 L152 47 M122 64 L152 47" stroke="${C.g3}" stroke-width="2"/>
          <circle class="il-pulse" cx="158" cy="47" r="13" fill="${C.g3}" fill-opacity="0.3" stroke="${C.ok}" stroke-width="2"/>
          <path d="M152 47 l4 4 l8 -9" stroke="${C.ok}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          <line x1="190" y1="16" x2="190" y2="80" stroke="${C.g0}" stroke-dasharray="4 3" stroke-width="2"/>
          <rect x="204" y="26" width="52" height="44" rx="7" fill="${C.g1}" fill-opacity="0.24" stroke="${C.g1}" stroke-width="1.5"/>
        `);

      case 'vram-budget':
        return svgEl(vb, cls, cardBg(C.cyan, h) + `
          <rect x="22" y="28" width="194" height="40" rx="9" fill="${C.surface}" stroke="${C.line}" stroke-width="1.6"/>
          <rect x="27" y="33" width="84" height="30" rx="6" fill="${C.accent}" fill-opacity="0.88"/>
          <rect class="il-move" x="115" y="33" width="60" height="30" rx="6" fill="${C.g3}" fill-opacity="0.88"/>
          <rect x="179" y="33" width="22" height="30" rx="5" fill="${C.g1}" fill-opacity="0.85"/>
          <line x1="208" y1="16" x2="208" y2="80" stroke="${C.g0}" stroke-width="2.4" stroke-dasharray="4 3"/>
          <circle class="il-pulse" cx="242" cy="48" r="14" fill="${C.g3}" fill-opacity="0.28" stroke="${C.ok}" stroke-width="2"/>
          <path d="M236 48 l4 4 l8 -8" stroke="${C.ok}" stroke-width="2.2" stroke-linecap="round"/>
        `);

      case 'serving-pool':
        return svgEl(vb, cls, cardBg(C.cyan, h) + `
          <rect x="22" y="20" width="68" height="56" rx="10" fill="${C.accent}" fill-opacity="0.22" stroke="${C.accent}" stroke-width="1.7"/>
          <rect x="30" y="29" width="52" height="12" rx="4" fill="${C.accent}" fill-opacity="0.85"/>
          <rect x="30" y="47" width="52" height="12" rx="4" fill="${C.blue}" fill-opacity="0.72"/>
          <path class="il-move" d="M96 48 H154" stroke="${C.cyan}" stroke-width="3" stroke-dasharray="5 3"/>
          <polygon class="il-move" points="151,41 163,48 151,55" fill="${C.cyan}"/>
          <rect x="170" y="18" width="86" height="24" rx="7" fill="${C.g3}" fill-opacity="0.25" stroke="${C.g3}" stroke-width="1.6"/>
          <rect x="170" y="54" width="86" height="24" rx="7" fill="${C.cyan}" fill-opacity="0.25" stroke="${C.cyan}" stroke-width="1.6"/>
          <circle cx="184" cy="30" r="5" fill="${C.g3}"/>
          <circle cx="184" cy="66" r="5" fill="${C.cyan}"/>
        `);

      case 'inference-flow':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <rect x="20" y="30" width="32" height="34" rx="6" fill="${C.g0}" fill-opacity="0.72" stroke="${C.g0}" stroke-width="1.5"/>
          <rect x="58" y="30" width="32" height="34" rx="6" fill="${C.g1}" fill-opacity="0.72" stroke="${C.g1}" stroke-width="1.5"/>
          <rect x="96" y="30" width="32" height="34" rx="6" fill="${C.accent}" fill-opacity="0.72" stroke="${C.accent}" stroke-width="1.5"/>
          <path class="il-move" d="M134 47 H162" stroke="${C.accent}" stroke-width="2.6"/>
          <polygon class="il-move" points="159,41 169,47 159,53" fill="${C.accent}"/>
          <rect x="174" y="20" width="84" height="22" rx="6" fill="${C.g3}" fill-opacity="0.4" stroke="${C.g3}" stroke-width="1.5"/>
          <rect x="174" y="52" width="84" height="22" rx="6" fill="${C.cyan}" fill-opacity="0.35" stroke="${C.cyan}" stroke-width="1.5"/>
        `);

      case 'paged-kv':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <g transform="translate(24, 20)">
            ${[0, 1, 2, 3, 4].map(i => {
              const fill = i < 3 ? C.accent : (i === 3 ? C.g3 : C.surface);
              const stroke = i < 3 ? C.accent : (i === 3 ? C.g3 : C.line);
              return `<rect class="${i === 3 ? 'il-pulse' : ''}" x="${i * 30}" y="0" width="24" height="24" rx="5" fill="${fill}" fill-opacity="${i < 4 ? 0.8 : 1}" stroke="${stroke}" stroke-width="1.5"/>`;
            }).join('')}
            ${[0, 1, 2, 3, 4].map(i => {
              const fill = i < 2 ? C.g2 : C.surface;
              const stroke = i < 2 ? C.g2 : C.line;
              return `<rect x="${i * 30}" y="30" width="24" height="24" rx="5" fill="${fill}" fill-opacity="${i < 2 ? 0.8 : 1}" stroke="${stroke}" stroke-width="1.5"/>`;
            }).join('')}
          </g>
          <path d="M188 74 L188 26 L252 26" stroke="${C.ink}" stroke-width="1.6"/>
          <rect x="196" y="52" width="52" height="16" rx="4" fill="${C.g1}" fill-opacity="0.85"/>
          <rect x="196" y="31" width="38" height="16" rx="4" fill="${C.g3}" fill-opacity="0.85"/>
        `);

      case 'speculative':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <g>
            ${[0, 1, 2, 3].map(i => {
              const ok = i < 3;
              return `
                <rect x="${26 + i * 58}" y="20" width="46" height="24" rx="6" fill="${ok ? C.g3 : C.g0}" fill-opacity="0.35" stroke="${ok ? C.ok : C.g0}" stroke-width="1.7"/>
                <circle class="${ok ? 'il-pulse' : ''}" cx="${49 + i * 58}" cy="66" r="10" fill="${ok ? C.ok : C.g0}" fill-opacity="0.3" stroke="${ok ? C.ok : C.g0}" stroke-width="1.8"/>
              `;
            }).join('')}
          </g>
        `);

      case 'batching':
        return svgEl(vb, cls, cardBg(C.blue, h) + `
          <rect x="22" y="14" width="106" height="13" rx="6.5" fill="${C.accent}" fill-opacity="0.88"/>
          <rect class="il-move" x="136" y="14" width="74" height="13" rx="6.5" fill="${C.g3}" fill-opacity="0.9"/>
          <rect x="22" y="33" width="146" height="13" rx="6.5" fill="${C.blue}" fill-opacity="0.82"/>
          <rect class="il-move" x="176" y="33" width="66" height="13" rx="6.5" fill="${C.g1}" fill-opacity="0.9"/>
          <rect x="22" y="52" width="76" height="13" rx="6.5" fill="${C.g2}" fill-opacity="0.88"/>
          <rect class="il-move" x="106" y="52" width="118" height="13" rx="6.5" fill="${C.cyan}" fill-opacity="0.88"/>
          <rect x="22" y="71" width="194" height="13" rx="6.5" fill="${C.g0}" fill-opacity="0.85"/>
        `);

      case 'kv-pair':
        return svgEl(vb, cls, cardBg(C.cyan, h) + `
          <rect x="24" y="18" width="110" height="24" rx="6" fill="${C.cyan}" fill-opacity="0.32" stroke="${C.cyan}" stroke-width="1.7"/>
          <rect x="24" y="52" width="110" height="24" rx="6" fill="${C.g2}" fill-opacity="0.32" stroke="${C.g2}" stroke-width="1.7"/>
          <rect class="il-move" x="142" y="18" width="28" height="24" rx="6" fill="${C.cyan}" fill-opacity="0.88"/>
          <rect class="il-move" x="142" y="52" width="28" height="24" rx="6" fill="${C.g2}" fill-opacity="0.88"/>
          <path d="M182 48 H218" stroke="${C.accent}" stroke-dasharray="4 3" stroke-width="2"/>
          <circle class="il-pulse" cx="236" cy="48" r="14" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2"/>
        `);

      case 'rag-hnsw':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <line x1="32" y1="24" x2="132" y2="20" stroke="${C.line}" stroke-width="1.6"/>
          <line x1="132" y1="20" x2="236" y2="28" stroke="${C.accent}" stroke-width="2.4"/>
          <line x1="32" y1="24" x2="72" y2="64" stroke="${C.line}" stroke-width="1.6"/>
          <line x1="72" y1="64" x2="128" y2="74" stroke="${C.accent}" stroke-width="2.4"/>
          <line x1="128" y1="74" x2="196" y2="66" stroke="${C.accent}" stroke-width="2.4"/>
          <line x1="132" y1="20" x2="128" y2="74" stroke="${C.accent}" stroke-dasharray="4 3" stroke-width="2"/>
          <line x1="196" y1="66" x2="236" y2="28" stroke="${C.line}" stroke-width="1.6"/>
          <circle cx="32" cy="24" r="7" fill="${C.surface}" stroke="${C.muted}" stroke-width="2"/>
          <circle cx="132" cy="20" r="8" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2.2"/>
          <circle cx="236" cy="28" r="7.5" fill="${C.cyan}" fill-opacity="0.35" stroke="${C.cyan}" stroke-width="2"/>
          <circle cx="72" cy="64" r="6.5" fill="${C.surface}" stroke="${C.muted}" stroke-width="2"/>
          <circle cx="128" cy="74" r="8" fill="${C.accent}"/>
          <circle class="il-pulse" cx="196" cy="66" r="10" fill="${C.g3}" fill-opacity="0.35" stroke="${C.ok}" stroke-width="2.4"/>
        `);

      case 'bitfield':
        return svgEl(vb, cls, cardBg(C.blue, h) + `
          <rect x="22" y="28" width="26" height="40" rx="6" fill="${C.g0}" fill-opacity="0.9"/>
          <rect x="54" y="28" width="76" height="40" rx="6" fill="${C.blue}" fill-opacity="0.86"/>
          <rect class="il-move" x="136" y="28" width="122" height="40" rx="6" fill="${C.g3}" fill-opacity="0.86"/>
          <line x1="79" y1="28" x2="79" y2="68" stroke="${C.surface}" stroke-width="1.8"/>
          <line x1="104" y1="28" x2="104" y2="68" stroke="${C.surface}" stroke-width="1.8"/>
          <line x1="166" y1="28" x2="166" y2="68" stroke="${C.surface}" stroke-width="1.8"/>
          <line x1="196" y1="28" x2="196" y2="68" stroke="${C.surface}" stroke-width="1.8"/>
          <line x1="226" y1="28" x2="226" y2="68" stroke="${C.surface}" stroke-width="1.8"/>
        `);

      case 'ternary':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <g transform="translate(26, 16)">
            ${[0, 1, 2, 3, 4].map(c => [0, 1, 2].map(r => {
              const v = (c + r + (h % 3)) % 3;
              const fill = v === 0 ? C.g3 : (v === 1 ? C.g0 : C.surface);
              return `<rect x="${c * 24}" y="${r * 22}" width="18" height="16" rx="4" fill="${fill}" fill-opacity="${v === 2 ? 1 : 0.86}" stroke="${C.line}" stroke-width="1.2"/>`;
            }).join('')).join('')}
          </g>
          <path d="M158 48 H196" stroke="${C.accent}" stroke-width="2.4"/>
          <circle class="il-pulse" cx="222" cy="48" r="20" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2.4"/>
          <path d="M214 48 h16 M222 40 v16" stroke="${C.lAccent}" stroke-width="2.8" stroke-linecap="round"/>
        `);

      case 'voronoi':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <polygon points="24,14 102,12 84,56 24,62" fill="${C.accent}" fill-opacity="0.24" stroke="${C.accent}" stroke-width="1.4"/>
          <polygon points="102,12 178,18 154,76 84,56" fill="${C.blue}" fill-opacity="0.2" stroke="${C.blue}" stroke-width="1.4"/>
          <polygon points="178,18 256,14 250,80 154,76" fill="${C.g3}" fill-opacity="0.25" stroke="${C.g3}" stroke-width="1.4"/>
          <circle cx="58" cy="38" r="6" fill="${C.accent}"/>
          <circle cx="128" cy="44" r="6" fill="${C.blue}"/>
          <circle cx="212" cy="48" r="6" fill="${C.ok}"/>
          <circle class="il-move" cx="186" cy="30" r="4" fill="${C.g0}"/>
          <line class="il-move" x1="186" y1="30" x2="208" y2="45" stroke="${C.g0}" stroke-width="2" stroke-dasharray="3 2"/>
        `);

      case 'load-tail':
        return svgEl(vb, cls, cardBg(C.g0, h) + `
          <path d="M20 72 Q58 18 102 52 T182 38 L182 78 L20 78 Z" fill="${C.cyan}" fill-opacity="0.18"/>
          <path d="M20 72 Q58 18 102 52 T182 38" stroke="${C.cyan}" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M156 76 L192 72 Q226 68 238 18 L238 78 L156 78 Z" fill="${C.g0}" fill-opacity="0.24"/>
          <path d="M156 76 L192 72 Q226 68 238 18" stroke="${C.g0}" stroke-width="2.8" stroke-linecap="round"/>
          <circle class="il-pulse" cx="238" cy="18" r="6" fill="${C.g0}"/>
        `);

      case 'gpu-warp':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <g transform="translate(24, 16)">
            ${[0, 1, 2, 3, 4, 5].map(c => [0, 1, 2].map(r => {
              const active = (c + r) % 2 === 0;
              return `<rect class="${active && c === 4 ? 'il-pulse' : ''}" x="${c * 21}" y="${r * 21}" width="16" height="16" rx="3.5" fill="${active ? C.g3 : C.accent}" fill-opacity="${active ? 0.85 : 0.35}" stroke="${active ? C.ok : C.accent}" stroke-width="1.2"/>`;
            }).join('')).join('')}
          </g>
          <path d="M164 76 L206 30 L256 30 L256 76 Z" fill="${C.accent}" fill-opacity="0.16"/>
          <path d="M164 76 L206 30 L256 30" stroke="${C.accent}" stroke-width="2.6" stroke-linecap="round"/>
          <circle class="il-pulse" cx="206" cy="30" r="5.5" fill="${C.g1}" stroke="${C.surface}" stroke-width="1.5"/>
        `);

      case 'cml-linear':
        return svgEl(vb, cls, cardBg(C.blue, h) + `
          <line x1="28" y1="78" x2="246" y2="78" stroke="${C.line}" stroke-width="1.6"/>
          <line x1="28" y1="78" x2="28" y2="14" stroke="${C.line}" stroke-width="1.6"/>
          <path d="M36 70 L236 20 L236 78 L36 78 Z" fill="${C.accent}" fill-opacity="0.12"/>
          <line x1="36" y1="70" x2="236" y2="20" stroke="${C.accent}" stroke-width="2.8" stroke-linecap="round"/>
          <circle cx="58" cy="60" r="5" fill="${C.blue}"/>
          <circle cx="96" cy="62" r="5" fill="${C.blue}"/>
          <circle cx="136" cy="40" r="5" fill="${C.blue}"/>
          <circle cx="178" cy="42" r="5" fill="${C.blue}"/>
          <circle class="il-pulse" cx="218" cy="22" r="5.5" fill="${C.g0}"/>
        `);

      case 'cml-logistic':
        return svgEl(vb, cls, cardBg(C.cyan, h) + `
          <line x1="28" y1="76" x2="246" y2="76" stroke="${C.line}" stroke-width="1.5"/>
          <line x1="28" y1="47" x2="246" y2="47" stroke="${C.line}" stroke-dasharray="4 4"/>
          <path d="M30 72 C92 72, 118 20, 184 20 L242 20 L242 76 L30 76 Z" fill="${C.accent}" fill-opacity="0.14"/>
          <path d="M30 72 C92 72, 118 20, 184 20 L242 20" stroke="${C.accent}" stroke-width="2.8" stroke-linecap="round"/>
          <circle cx="56" cy="68" r="5" fill="${C.cyan}"/>
          <circle cx="82" cy="66" r="5" fill="${C.cyan}"/>
          <circle cx="186" cy="24" r="5" fill="${C.g0}"/>
          <circle cx="216" cy="24" r="5" fill="${C.g0}"/>
          <circle class="il-move" cx="132" cy="47" r="6" fill="${C.accent}" stroke="${C.surface}" stroke-width="2"/>
        `);

      case 'cml-tree':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <line x1="94" y1="22" x2="54" y2="48" stroke="${C.ink}" stroke-width="1.8"/>
          <line x1="94" y1="22" x2="134" y2="48" stroke="${C.ink}" stroke-width="1.8"/>
          <line x1="54" y1="48" x2="34" y2="74" stroke="${C.ink}" stroke-width="1.8"/>
          <line x1="54" y1="48" x2="74" y2="74" stroke="${C.ink}" stroke-width="1.8"/>
          <circle cx="94" cy="22" r="8" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2"/>
          <circle cx="54" cy="48" r="7" fill="${C.blue}" fill-opacity="0.3" stroke="${C.blue}" stroke-width="2"/>
          <rect x="122" y="40" width="24" height="16" rx="4" fill="${C.g3}" fill-opacity="0.88"/>
          <rect x="22" y="66" width="24" height="16" rx="4" fill="${C.g0}" fill-opacity="0.88"/>
          <rect class="il-pulse" x="62" y="66" width="24" height="16" rx="4" fill="${C.g3}" fill-opacity="0.92"/>
          <g transform="translate(174, 16)">
            <rect x="0" y="0" width="78" height="64" rx="8" fill="${C.surface}" stroke="${C.line}" stroke-width="1.5"/>
            <rect x="3" y="3" width="34" height="28" rx="4" fill="${C.g0}" fill-opacity="0.35"/>
            <rect x="3" y="34" width="34" height="27" rx="4" fill="${C.g3}" fill-opacity="0.35"/>
            <rect x="40" y="3" width="35" height="58" rx="4" fill="${C.accent}" fill-opacity="0.28"/>
            <line x1="38" y1="0" x2="38" y2="64" stroke="${C.accent}" stroke-width="2"/>
            <line x1="0" y1="32" x2="38" y2="32" stroke="${C.blue}" stroke-width="2"/>
          </g>
        `);

      case 'cml-boost':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <path d="M26 68 Q84 18 138 52 T252 24" stroke="${C.muted}" stroke-width="2" stroke-dasharray="4 3"/>
          <path class="il-move" d="M26 64 L64 64 L64 38 L104 38 L104 32 L146 32 L146 52 L196 52 L196 26 L252 26" stroke="${C.accent}" stroke-width="3" stroke-linejoin="round"/>
          <circle cx="64" cy="38" r="5" fill="${C.g3}"/>
          <circle cx="146" cy="52" r="5" fill="${C.g1}"/>
          <circle class="il-pulse" cx="196" cy="26" r="5.5" fill="${C.g0}"/>
        `);

      case 'cml-val':
        return svgEl(vb, cls, cardBg(C.g0, h) + `
          <line x1="26" y1="78" x2="250" y2="78" stroke="${C.line}" stroke-width="1.6"/>
          <path d="M30 24 Q100 72 238 74" stroke="${C.blue}" stroke-width="2.4"/>
          <path d="M30 20 Q104 82 152 50 T242 20" stroke="${C.g0}" stroke-width="2.8"/>
          <line x1="126" y1="14" x2="126" y2="78" stroke="${C.ok}" stroke-dasharray="4 3" stroke-width="2"/>
          <circle class="il-pulse" cx="126" cy="55" r="6" fill="${C.ok}" stroke="${C.surface}" stroke-width="1.8"/>
        `);

      case 'cml-roc':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <rect x="30" y="14" width="76" height="68" rx="7" fill="${C.surface}" stroke="${C.line}" stroke-width="1.5"/>
          <path d="M30 82 Q36 20 106 14 L106 82 Z" fill="${C.accent}" fill-opacity="0.2"/>
          <line x1="30" y1="82" x2="106" y2="14" stroke="${C.line}" stroke-dasharray="4 3"/>
          <path d="M30 82 Q36 20 106 14" stroke="${C.accent}" stroke-width="2.8"/>
          <circle class="il-move" cx="48" cy="34" r="5.5" fill="${C.g0}" stroke="${C.surface}" stroke-width="1.5"/>
          <g transform="translate(142, 18)">
            <rect x="0" y="0" width="38" height="28" rx="5" fill="${C.g3}" fill-opacity="0.78"/>
            <rect x="44" y="0" width="38" height="28" rx="5" fill="${C.g0}" fill-opacity="0.38"/>
            <rect x="0" y="34" width="38" height="28" rx="5" fill="${C.g1}" fill-opacity="0.45"/>
            <rect x="44" y="34" width="38" height="28" rx="5" fill="${C.g3}" fill-opacity="0.58"/>
          </g>
        `);

      case 'cml-feat':
        return svgEl(vb, cls, cardBg(C.g0, h) + `
          <rect x="26" y="54" width="14" height="24" rx="3" fill="${C.g0}" fill-opacity="0.78"/>
          <rect x="44" y="30" width="14" height="48" rx="3" fill="${C.g0}" fill-opacity="0.92"/>
          <rect x="62" y="44" width="14" height="34" rx="3" fill="${C.g0}" fill-opacity="0.68"/>
          <rect x="80" y="64" width="14" height="14" rx="3" fill="${C.g0}" fill-opacity="0.55"/>
          <path class="il-move" d="M108 50 H142" stroke="${C.accent}" stroke-width="2.4"/>
          <polygon class="il-move" points="139,45 147,50 139,55" fill="${C.accent}"/>
          <path d="M158 76 C180 76, 188 20, 208 20 C228 20, 236 76, 258 76 Z" fill="${C.accent}" fill-opacity="0.28" stroke="${C.accent}" stroke-width="2.4"/>
        `);

      case 'cml-forecast':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <path d="M22 64 L54 52 L84 60 L118 38 L148 46" stroke="${C.ink}" stroke-width="2.6" stroke-linejoin="round"/>
          <line x1="148" y1="14" x2="148" y2="80" stroke="${C.line}" stroke-dasharray="4 3" stroke-width="1.6"/>
          <polygon class="il-pulse" points="148,46 254,16 254,66" fill="${C.accent}" fill-opacity="0.28"/>
          <path d="M148 46 L202 38 L254 32" stroke="${C.accent}" stroke-width="2.6" stroke-dasharray="5 3"/>
        `);

      case 'cml-cal':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <line x1="34" y1="78" x2="122" y2="16" stroke="${C.line}" stroke-dasharray="4 3" stroke-width="1.8"/>
          <path d="M34 74 C60 72, 82 26, 122 18" stroke="${C.accent}" stroke-width="2.8"/>
          <circle cx="52" cy="68" r="4.5" fill="${C.g0}"/>
          <circle cx="76" cy="44" r="4.5" fill="${C.g3}"/>
          <circle cx="104" cy="24" r="4.5" fill="${C.accent}"/>
          <g transform="translate(158, 20)">
            <rect x="0" y="34" width="20" height="24" rx="4" fill="${C.blue}" fill-opacity="0.72"/>
            <rect x="26" y="18" width="20" height="40" rx="4" fill="${C.accent}" fill-opacity="0.82"/>
            <rect class="il-rise" x="52" y="6" width="20" height="52" rx="4" fill="${C.g3}" fill-opacity="0.88"/>
          </g>
        `);

      case 'cml-rank':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <rect x="28" y="18" width="136" height="16" rx="5" fill="${C.g3}" fill-opacity="0.86"/>
          <rect class="il-move" x="28" y="40" width="98" height="16" rx="5" fill="${C.accent}" fill-opacity="0.86"/>
          <rect x="28" y="62" width="68" height="16" rx="5" fill="${C.g1}" fill-opacity="0.86"/>
          <path class="il-rise" d="M196 64 C224 64, 224 24, 196 24" stroke="${C.accent}" stroke-width="2.4"/>
          <polygon points="199,19 189,24 199,29" fill="${C.accent}"/>
        `);

      case 'cml-tune':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <ellipse cx="88" cy="48" rx="58" ry="32" fill="${C.accent}" fill-opacity="0.1" stroke="${C.line}" stroke-width="1.4"/>
          <ellipse cx="88" cy="48" rx="38" ry="20" fill="${C.accent}" fill-opacity="0.18" stroke="${C.accent}" stroke-width="1.4"/>
          <ellipse cx="88" cy="48" rx="16" ry="9" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="1.8"/>
          <circle class="il-pulse" cx="88" cy="48" r="4.5" fill="${C.accent}"/>
          <polygon points="174,18 256,18 228,76 202,76" fill="${C.g3}" fill-opacity="0.32" stroke="${C.g3}" stroke-width="1.8"/>
        `);

      case 'cml-shap':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <line x1="138" y1="14" x2="138" y2="82" stroke="${C.ink}" stroke-width="1.6"/>
          <rect x="138" y="18" width="76" height="15" rx="4" fill="${C.g3}" fill-opacity="0.88"/>
          <rect class="il-move" x="72" y="40" width="66" height="15" rx="4" fill="${C.g0}" fill-opacity="0.88"/>
          <rect x="138" y="62" width="48" height="15" rx="4" fill="${C.accent}" fill-opacity="0.88"/>
        `);

      case 'cml-loss':
        return svgEl(vb, cls, cardBg(C.g0, h) + `
          <path d="M26 20 Q84 86 142 20" stroke="${C.accent}" stroke-width="2.8" stroke-linecap="round"/>
          <path d="M154 28 L204 72 L254 16" stroke="${C.g0}" stroke-width="2.8" stroke-linecap="round"/>
          <circle class="il-pulse" cx="84" cy="53" r="5" fill="${C.accent}"/>
          <circle class="il-pulse" cx="204" cy="72" r="5" fill="${C.g0}"/>
        `);

      case 'two-tower':
        return svgEl(vb, cls, cardBg(C.g1, h) + `
          <polygon points="24,18 86,28 86,68 24,78" fill="${C.accent}" fill-opacity="0.28" stroke="${C.accent}" stroke-width="1.8"/>
          <polygon points="148,28 210,18 210,78 148,68" fill="${C.g3}" fill-opacity="0.28" stroke="${C.g3}" stroke-width="1.8"/>
          <circle class="il-pulse" cx="117" cy="48" r="12" fill="${C.g1}" fill-opacity="0.35" stroke="${C.g1}" stroke-width="2.2"/>
          <line x1="86" y1="48" x2="105" y2="48" stroke="${C.accent}" stroke-width="2"/>
          <line x1="129" y1="48" x2="148" y2="48" stroke="${C.g3}" stroke-width="2"/>
          <rect x="226" y="22" width="32" height="52" rx="6" fill="${C.surface}" stroke="${C.blue}" stroke-width="1.5"/>
          <rect x="232" y="29" width="20" height="10" rx="2.5" fill="${C.g3}" fill-opacity="0.8"/>
          <rect x="232" y="43" width="20" height="10" rx="2.5" fill="${C.accent}" fill-opacity="0.65"/>
        `);

      case 'radar-bars':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <polygon points="74,14 114,34 100,78 48,78 34,34" fill="${C.surface}" stroke="${C.line}" stroke-width="1.5"/>
          <polygon class="il-pulse" points="74,22 106,38 94,70 54,66 44,38" fill="${C.accent}" fill-opacity="0.32" stroke="${C.accent}" stroke-width="2"/>
          <rect x="148" y="20" width="102" height="12" rx="4" fill="${C.accent}" fill-opacity="0.86"/>
          <rect x="148" y="42" width="80" height="12" rx="4" fill="${C.g3}" fill-opacity="0.86"/>
          <rect x="148" y="64" width="60" height="12" rx="4" fill="${C.g1}" fill-opacity="0.86"/>
        `);

      case 'frontier-plot':
        return svgEl(vb, cls, cardBg(C.blue, h) + `
          <line x1="28" y1="78" x2="250" y2="78" stroke="${C.line}" stroke-width="1.6"/>
          <line x1="28" y1="78" x2="28" y2="14" stroke="${C.line}" stroke-width="1.6"/>
          <path d="M46 66 Q98 24 218 18" stroke="${C.accent}" stroke-dasharray="4 3" stroke-width="2"/>
          <circle cx="66" cy="58" r="6" fill="${C.g0}"/>
          <circle cx="108" cy="40" r="6" fill="${C.g0}"/>
          <circle cx="162" cy="34" r="6" fill="${C.blue}"/>
          <circle class="il-pulse" cx="218" cy="18" r="7.5" fill="${C.blue}" stroke="${C.surface}" stroke-width="2"/>
          <circle cx="144" cy="62" r="4.5" fill="${C.muted}" opacity="0.55"/>
        `);

      case 'interview-cards':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <rect x="38" y="24" width="112" height="56" rx="9" fill="${C.surface}" stroke="${C.line}" stroke-width="1.5"/>
          <rect class="il-move" x="56" y="14" width="112" height="56" rx="9" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="1.8"/>
          <line x1="74" y1="34" x2="144" y2="34" stroke="${C.accent}" stroke-width="2.6" stroke-linecap="round"/>
          <line x1="74" y1="47" x2="124" y2="47" stroke="${C.muted}" stroke-width="2" stroke-linecap="round"/>
          <circle class="il-pulse" cx="216" cy="46" r="18" fill="${C.g3}" fill-opacity="0.28" stroke="${C.ok}" stroke-width="2"/>
          <path d="M208 46 l5 5 l10 -10" stroke="${C.ok}" stroke-width="2.4" stroke-linecap="round"/>
        `);

      case 'gpu-collectives':
        return svgEl(vb, cls, cardBg(C.blue, h) + `
          <ellipse cx="102" cy="48" rx="54" ry="26" stroke="${C.accent}" stroke-width="2" stroke-dasharray="5 3" fill="none"/>
          <path class="il-spin" d="M102 22 A54 26 0 0 1 156 48" stroke="${C.cyan}" stroke-width="2.6" stroke-linecap="round" fill="none"/>
          <line x1="60" y1="32" x2="102" y2="48" stroke="${C.line}" stroke-width="1.3"/>
          <line x1="144" y1="32" x2="102" y2="48" stroke="${C.line}" stroke-width="1.3"/>
          <line x1="60" y1="64" x2="102" y2="48" stroke="${C.line}" stroke-width="1.3"/>
          <line x1="144" y1="64" x2="102" y2="48" stroke="${C.line}" stroke-width="1.3"/>
          <polygon points="102,40 111,48 102,56 93,48" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="1.6"/>
          <rect x="92" y="14" width="20" height="14" rx="4" fill="${C.blue}" fill-opacity="0.88"/>
          <rect x="142" y="26" width="20" height="14" rx="4" fill="${C.cyan}" fill-opacity="0.88"/>
          <rect x="142" y="56" width="20" height="14" rx="4" fill="${C.g3}" fill-opacity="0.88"/>
          <rect x="92" y="68" width="20" height="14" rx="4" fill="${C.g1}" fill-opacity="0.88"/>
          <rect x="42" y="56" width="20" height="14" rx="4" fill="${C.g0}" fill-opacity="0.88"/>
          <rect x="42" y="26" width="20" height="14" rx="4" fill="${C.accent}" fill-opacity="0.88"/>
          <g transform="translate(188, 22)">
            <rect x="0" y="0" width="52" height="10" rx="3.5" fill="${C.blue}" fill-opacity="0.8"/>
            <rect x="0" y="15" width="38" height="10" rx="3.5" fill="${C.cyan}" fill-opacity="0.8"/>
            <rect class="il-move" x="0" y="30" width="58" height="10" rx="3.5" fill="${C.g3}" fill-opacity="0.85"/>
            <rect x="0" y="45" width="44" height="10" rx="3.5" fill="${C.g1}" fill-opacity="0.85"/>
          </g>
        `);

      case 'site-sysdesign':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          ${isoBox(56, 36, 34, 14, 16, C.accentSoft, C.surface, C.surface2, C.accent)}
          ${isoBox(140, 22, 42, 16, 20, C.blue, C.surface, C.surface2, C.blue)}
          ${isoBox(224, 38, 34, 14, 16, C.g3, C.surface, C.surface2, C.g3)}
          <path class="il-move" d="M74 44 L118 32" stroke="${C.accent}" stroke-width="2.2" stroke-dasharray="4 3"/>
          <path class="il-move" d="M162 34 L204 46" stroke="${C.cyan}" stroke-width="2.2" stroke-dasharray="4 3"/>
          <circle class="il-pulse" cx="140" cy="30" r="4.5" fill="${C.g1}"/>
        `);

      case 'site-protocols':
        return svgEl(vb, cls, cardBg(C.cyan, h) + `
          <rect x="26" y="20" width="38" height="56" rx="7" fill="${C.surface}" stroke="${C.blue}" stroke-width="1.8"/>
          <rect x="216" y="20" width="38" height="56" rx="7" fill="${C.surface}" stroke="${C.cyan}" stroke-width="1.8"/>
          <line x1="68" y1="36" x2="212" y2="36" stroke="${C.line}" stroke-width="1.8" stroke-dasharray="4 3"/>
          <line x1="68" y1="60" x2="212" y2="60" stroke="${C.line}" stroke-width="1.8" stroke-dasharray="4 3"/>
          <rect class="il-move" x="96" y="28" width="26" height="16" rx="4" fill="${C.cyan}" fill-opacity="0.88"/>
          <rect class="il-move" x="156" y="52" width="26" height="16" rx="4" fill="${C.g0}" fill-opacity="0.86"/>
          <line x1="34" y1="34" x2="56" y2="34" stroke="${C.blue}" stroke-width="2" stroke-linecap="round"/>
          <line x1="34" y1="46" x2="52" y2="46" stroke="${C.muted}" stroke-width="2" stroke-linecap="round"/>
          <line x1="224" y1="34" x2="246" y2="34" stroke="${C.cyan}" stroke-width="2" stroke-linecap="round"/>
          <line x1="224" y1="46" x2="242" y2="46" stroke="${C.muted}" stroke-width="2" stroke-linecap="round"/>
        `);

      case 'site-electronics':
        return svgEl(vb, cls, cardBg(C.g1, h) + `
          <rect x="34" y="22" width="96" height="52" rx="8" fill="none" stroke="${C.ink}" stroke-width="2"/>
          <rect x="64" y="15" width="34" height="14" rx="3" fill="${C.g1}" fill-opacity="0.88" stroke="${C.ink}" stroke-width="1.4"/>
          <line x1="34" y1="42" x2="26" y2="42" stroke="${C.g0}" stroke-width="2.4"/>
          <line x1="34" y1="54" x2="26" y2="54" stroke="${C.blue}" stroke-width="2.4"/>
          <circle class="il-pulse" cx="130" cy="48" r="9" fill="${C.g3}" fill-opacity="0.32" stroke="${C.ok}" stroke-width="2"/>
          <line x1="164" y1="18" x2="164" y2="78" stroke="${C.line}" stroke-width="1.5" stroke-dasharray="4 3"/>
          <path d="M184 36 h16 l4 -8 l6 16 l6 -16 l6 16 l4 -8 h26" stroke="${C.accent}" stroke-width="2" stroke-linejoin="round" fill="none"/>
          <path d="M184 62 h30 m12 -9 v18 m8 -18 v18 m0 -9 h22" stroke="${C.cyan}" stroke-width="2" fill="none"/>
        `);

      case 'site-arduino':
        return svgEl(vb, cls, cardBg(C.cyan, h) + `
          <rect x="26" y="18" width="98" height="60" rx="8" fill="${C.cyan}" fill-opacity="0.22" stroke="${C.cyan}" stroke-width="1.8"/>
          <rect x="52" y="34" width="44" height="28" rx="4" fill="${C.surface}" stroke="${C.ink}" stroke-width="1.6"/>
          <circle cx="38" cy="29" r="3" fill="${C.g1}"/>
          <circle cx="38" cy="67" r="3" fill="${C.g1}"/>
          <circle class="il-pulse" cx="110" cy="30" r="3.5" fill="${C.ok}"/>
          <path class="il-move" d="M124 38 C144 38, 142 28, 162 28" stroke="${C.g0}" stroke-width="2" fill="none"/>
          <path d="M124 58 C144 58, 142 68, 162 68" stroke="${C.blue}" stroke-width="2" fill="none"/>
          <rect x="166" y="18" width="88" height="60" rx="8" fill="${C.surface}" stroke="${C.line}" stroke-width="1.6"/>
          <line x1="178" y1="32" x2="218" y2="32" stroke="${C.accent}" stroke-width="2.4" stroke-linecap="round"/>
          <line x1="178" y1="45" x2="240" y2="45" stroke="${C.cyan}" stroke-width="2.4" stroke-linecap="round"/>
          <line x1="178" y1="58" x2="226" y2="58" stroke="${C.g3}" stroke-width="2.4" stroke-linecap="round"/>
        `);

      case 'site-rover':
        return svgEl(vb, cls, cardBg(C.g0, h) + `
          <rect x="28" y="32" width="30" height="14" rx="4" fill="${C.blue}" fill-opacity="0.32" stroke="${C.blue}" stroke-width="1.5"/>
          <circle cx="34" cy="60" r="8" fill="${C.surface2}" stroke="${C.ink}" stroke-width="1.6"/>
          <circle cx="56" cy="60" r="8" fill="${C.surface2}" stroke="${C.ink}" stroke-width="1.6"/>
          <path class="il-move" d="M84 48 H118" stroke="${C.accent}" stroke-width="2.2" stroke-dasharray="4 3"/>
          <polygon class="il-move" points="116,43 125,48 116,53" fill="${C.accent}"/>
          <rect x="142" y="34" width="94" height="24" rx="7" fill="${C.g0}" fill-opacity="0.28" stroke="${C.g0}" stroke-width="1.8"/>
          <rect x="168" y="22" width="38" height="12" rx="4" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="1.5"/>
          <circle class="il-spin" cx="158" cy="62" r="12" fill="${C.surface}" stroke="${C.ink}" stroke-width="2.2"/>
          <circle class="il-spin" cx="220" cy="62" r="12" fill="${C.surface}" stroke="${C.ink}" stroke-width="2.2"/>
          <circle cx="158" cy="62" r="3.5" fill="${C.g0}"/>
          <circle cx="220" cy="62" r="3.5" fill="${C.g0}"/>
        `);

      case 'site-algos':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <rect x="28" y="54" width="22" height="22" rx="4" fill="${C.blue}" fill-opacity="0.72"/>
          <rect class="il-rise" x="58" y="34" width="22" height="42" rx="4" fill="${C.accent}" fill-opacity="0.88"/>
          <rect class="il-move" x="88" y="44" width="22" height="32" rx="4" fill="${C.g0}" fill-opacity="0.86"/>
          <rect x="118" y="24" width="22" height="52" rx="4" fill="${C.g3}" fill-opacity="0.86"/>
          <path d="M69 24 Q84 10 99 34" stroke="${C.accent}" stroke-width="2" stroke-dasharray="3 2" fill="none"/>
          <rect x="166" y="18" width="88" height="60" rx="8" fill="${C.surface}" stroke="${C.line}" stroke-width="1.6"/>
          <line x1="178" y1="32" x2="214" y2="32" stroke="${C.g3}" stroke-width="2.4" stroke-linecap="round"/>
          <line x1="186" y1="45" x2="238" y2="45" stroke="${C.accent}" stroke-width="2.4" stroke-linecap="round"/>
          <line x1="186" y1="58" x2="226" y2="58" stroke="${C.blue}" stroke-width="2.4" stroke-linecap="round"/>
        `);

      case 'ab-experiment':
        return svgEl(vb, cls, cardBg(C.g3, h) + `
          <line x1="26" y1="74" x2="180" y2="74" stroke="${C.line}" stroke-width="1.5"/>
          <path d="M28 74 C48 74, 60 22, 86 22 C112 22, 124 74, 144 74 Z" fill="${C.blue}" fill-opacity="0.22" stroke="${C.blue}" stroke-width="2.2"/>
          <path d="M74 74 C94 74, 108 18, 134 18 C160 18, 170 74, 180 74 Z" fill="${C.g3}" fill-opacity="0.26" stroke="${C.g3}" stroke-width="2.4"/>
          <line x1="86" y1="22" x2="86" y2="74" stroke="${C.blue}" stroke-width="1.3" stroke-dasharray="3 3"/>
          <line x1="134" y1="18" x2="134" y2="74" stroke="${C.ok}" stroke-width="1.3" stroke-dasharray="3 3"/>
          <path class="il-move" d="M88 30 H130" stroke="${C.accent}" stroke-width="2"/>
          <polygon class="il-move" points="127,26 134,30 127,34" fill="${C.accent}"/>
          <line x1="204" y1="18" x2="204" y2="76" stroke="${C.line}" stroke-width="1.6" stroke-dasharray="3 3"/>
          <line x1="194" y1="36" x2="220" y2="36" stroke="${C.blue}" stroke-width="2.4" stroke-linecap="round"/>
          <circle cx="207" cy="36" r="4.5" fill="${C.blue}"/>
          <line x1="214" y1="58" x2="252" y2="58" stroke="${C.ok}" stroke-width="2.6" stroke-linecap="round"/>
          <line x1="214" y1="52" x2="214" y2="64" stroke="${C.ok}" stroke-width="2"/>
          <line x1="252" y1="52" x2="252" y2="64" stroke="${C.ok}" stroke-width="2"/>
          <circle class="il-pulse" cx="233" cy="58" r="5.5" fill="${C.ok}" stroke="${C.surface}" stroke-width="1.5"/>
        `);

      case 'vector-hnsw':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <g opacity="0.55">
            <polygon points="24,18 96,14 82,56 26,64" fill="${C.blue}" fill-opacity="0.09" stroke="${C.line}" stroke-width="1.2"/>
            <polygon points="96,14 176,18 156,74 82,56" fill="${C.accent}" fill-opacity="0.1" stroke="${C.line}" stroke-width="1.2"/>
            <polygon points="176,18 256,16 248,78 156,74" fill="${C.g3}" fill-opacity="0.1" stroke="${C.line}" stroke-width="1.2"/>
          </g>
          <path d="M36 28 Q106 10 176 26 Q216 14 238 30" stroke="${C.accent}" stroke-width="2.2" fill="none" stroke-dasharray="4 2"/>
          <line x1="56" y1="62" x2="108" y2="54" stroke="${C.blue}" stroke-width="1.8"/>
          <line x1="108" y1="54" x2="148" y2="68" stroke="${C.accent}" stroke-width="2.2"/>
          <line x1="148" y1="68" x2="206" y2="58" stroke="${C.ok}" stroke-width="2.4"/>
          <line x1="176" y1="26" x2="206" y2="58" stroke="${C.accent}" stroke-width="1.5" stroke-dasharray="3 2"/>
          <line x1="36" y1="28" x2="56" y2="62" stroke="${C.muted}" stroke-width="1.3" stroke-dasharray="3 2"/>
          <circle cx="36" cy="28" r="6" fill="${C.surface}" stroke="${C.accent}" stroke-width="2"/>
          <circle cx="176" cy="26" r="6.5" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2"/>
          <circle cx="238" cy="30" r="5" fill="${C.surface}" stroke="${C.cyan}" stroke-width="1.8"/>
          <circle cx="56" cy="62" r="5.5" fill="${C.blue}" fill-opacity="0.8"/>
          <circle cx="108" cy="54" r="6" fill="${C.blue}"/>
          <circle cx="148" cy="68" r="6.5" fill="${C.accent}"/>
          <circle class="il-pulse" cx="206" cy="58" r="8.5" fill="${C.g3}" fill-opacity="0.35" stroke="${C.ok}" stroke-width="2.3"/>
        `);

      case 'agent-guardrails':
        return svgEl(vb, cls, cardBg(C.ok, h) + `
          <path d="M74 14 L108 26 V50 C108 68 92 78 74 84 C56 78 40 68 40 50 V26 Z" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2.2" stroke-linejoin="round"/>
          <path class="il-pulse" d="M62 49 L71 58 L87 40" stroke="${C.ok}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
          <g transform="translate(132, 22)">
            <rect x="0" y="0" width="112" height="13" rx="4.5" fill="${C.g3}" fill-opacity="0.22" stroke="${C.ok}" stroke-width="1.4"/>
            <circle cx="10" cy="6.5" r="3.2" fill="${C.ok}"/>
            <line x1="20" y1="6.5" x2="94" y2="6.5" stroke="${C.ok}" stroke-width="2" stroke-linecap="round"/>
            <rect x="0" y="21" width="112" height="13" rx="4.5" fill="${C.g0}" fill-opacity="0.22" stroke="${C.g0}" stroke-width="1.4"/>
            <circle cx="10" cy="27.5" r="3.2" fill="${C.g0}"/>
            <line x1="20" y1="27.5" x2="74" y2="27.5" stroke="${C.g0}" stroke-width="2" stroke-dasharray="4 3" stroke-linecap="round"/>
            <line x1="94" y1="23" x2="103" y2="32" stroke="${C.g0}" stroke-width="2.2" stroke-linecap="round"/>
            <line x1="103" y1="23" x2="94" y2="32" stroke="${C.g0}" stroke-width="2.2" stroke-linecap="round"/>
            <rect x="0" y="42" width="112" height="13" rx="4.5" fill="${C.cyan}" fill-opacity="0.2" stroke="${C.cyan}" stroke-width="1.4"/>
            <circle cx="10" cy="48.5" r="3.2" fill="${C.cyan}"/>
            <line x1="20" y1="48.5" x2="88" y2="48.5" stroke="${C.cyan}" stroke-width="2" stroke-linecap="round"/>
          </g>
        `);

      case 'agent-memory':
        return svgEl(vb, cls, cardBg(C.cyan, h) + `
          <g>
            ${isoBox(110, 44, 74, 18, 7, C.surface, C.surface2, C.surface2, C.blue)}
            <g class="il-rise">
              ${isoBox(110, 27, 74, 18, 7, C.accentSoft, C.surface, C.surface2, C.accent)}
            </g>
            <g class="il-move">
              ${isoBox(110, 10, 74, 18, 7, C.cyan, C.accentSoft, C.blue, C.cyan)}
            </g>
          </g>
          <path d="M46 68 V24" stroke="${C.g3}" stroke-width="2.2" stroke-linecap="round"/>
          <polygon points="41,28 46,19 51,28" fill="${C.g3}"/>
          <g transform="translate(178, 24)">
            <rect x="0" y="0" width="64" height="9" rx="3.5" fill="${C.cyan}" fill-opacity="0.88"/>
            <rect x="0" y="18" width="48" height="9" rx="3.5" fill="${C.accent}" fill-opacity="0.72"/>
            <rect x="0" y="36" width="32" height="9" rx="3.5" fill="${C.blue}" fill-opacity="0.48"/>
          </g>
        `);

      case 'agent-checkpoint':
        return svgEl(vb, cls, cardBg(C.g1, h) + `
          <line x1="30" y1="58" x2="246" y2="58" stroke="${C.line}" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M138 58 C154 58, 160 30, 180 30 H232" stroke="${C.cyan}" stroke-width="2.2" fill="none"/>
          <path class="il-move" d="M178 44 C156 14, 108 14, 86 44" stroke="${C.g0}" stroke-width="2.2" stroke-dasharray="4 3" fill="none"/>
          <polygon class="il-move" points="84,38 82,49 92,44" fill="${C.g0}"/>
          <circle cx="44" cy="58" r="6" fill="${C.blue}"/>
          <polygon points="84,48 94,58 84,68 74,58" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2"/>
          <circle cx="112" cy="58" r="5" fill="${C.surface}" stroke="${C.muted}" stroke-width="2"/>
          <polygon points="138,48 148,58 138,68 128,58" fill="${C.g3}" fill-opacity="0.85" stroke="${C.ok}" stroke-width="1.8"/>
          <polygon class="il-pulse" points="184,48 194,58 184,68 174,58" fill="${C.g1}" stroke="${C.g1}" stroke-width="1.8"/>
          <circle cx="232" cy="58" r="6" fill="${C.muted}" opacity="0.5"/>
          <circle class="il-pulse" cx="232" cy="30" r="7" fill="${C.cyan}" fill-opacity="0.35" stroke="${C.cyan}" stroke-width="2"/>
        `);

      case 'agent-tools':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <g transform="translate(30, 18)">
            <rect x="0" y="0" width="36" height="26" rx="6" fill="${C.accent}" fill-opacity="0.82"/>
            <rect x="44" y="0" width="36" height="26" rx="6" fill="${C.g3}" fill-opacity="0.82"/>
            <rect x="88" y="0" width="36" height="26" rx="6" fill="${C.surface}" stroke="${C.line}" stroke-width="1.5" stroke-dasharray="3 2"/>
            <rect x="0" y="34" width="36" height="26" rx="6" fill="${C.cyan}" fill-opacity="0.78"/>
            <rect x="44" y="34" width="36" height="26" rx="6" fill="${C.surface}" stroke="${C.line}" stroke-width="1.5" stroke-dasharray="3 2"/>
            <rect x="88" y="34" width="36" height="26" rx="6" fill="${C.g1}" fill-opacity="0.82"/>
          </g>
          <path d="M158 31 H178 L194 48" stroke="${C.accent}" stroke-width="2" fill="none"/>
          <path d="M158 65 H178 L194 48" stroke="${C.g1}" stroke-width="2" fill="none"/>
          <rect class="il-move" x="196" y="30" width="52" height="36" rx="8" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2"/>
          <circle class="il-pulse" cx="222" cy="48" r="8" fill="${C.ok}" fill-opacity="0.85"/>
        `);

      case 'agent-data-access':
        return svgEl(vb, cls, cardBg(C.blue, h) + `
          <ellipse cx="62" cy="26" rx="28" ry="9" fill="${C.blue}" fill-opacity="0.35" stroke="${C.blue}" stroke-width="1.8"/>
          <path d="M34 26 V68 A28 9 0 0 0 90 68 V26" fill="${C.blue}" fill-opacity="0.14" stroke="${C.blue}" stroke-width="1.8"/>
          <path d="M34 40 A28 9 0 0 0 90 40" stroke="${C.blue}" stroke-width="1.4" fill="none"/>
          <path d="M34 54 A28 9 0 0 0 90 54" stroke="${C.blue}" stroke-width="1.4" fill="none"/>
          <polygon points="116,22 150,36 150,60 116,74" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="1.8" stroke-linejoin="round"/>
          <path class="il-move" d="M94 48 H114" stroke="${C.accent}" stroke-width="2.2"/>
          <path d="M152 48 H172" stroke="${C.cyan}" stroke-width="2"/>
          <g transform="translate(174, 22)">
            <rect x="0" y="0" width="72" height="13" rx="4" fill="${C.g3}" fill-opacity="0.72"/>
            <rect x="0" y="20" width="72" height="13" rx="4" fill="${C.surface2}" stroke="${C.g0}" stroke-width="1.4" stroke-dasharray="4 3"/>
            <rect class="il-pulse" x="0" y="40" width="72" height="13" rx="4" fill="${C.cyan}" fill-opacity="0.72"/>
          </g>
        `);

      case 'agent-context':
        return svgEl(vb, cls, cardBg(C.g1, h) + `
          <rect x="28" y="28" width="222" height="36" rx="9" fill="${C.surface}" stroke="${C.line}" stroke-width="1.7"/>
          <rect x="33" y="33" width="44" height="26" rx="5.5" fill="${C.blue}" fill-opacity="0.88"/>
          <rect x="81" y="33" width="38" height="26" rx="5.5" fill="${C.accent}" fill-opacity="0.86"/>
          <rect class="il-move" x="123" y="33" width="46" height="26" rx="5.5" fill="${C.g3}" fill-opacity="0.86"/>
          <rect x="173" y="33" width="26" height="26" rx="5.5" fill="${C.g1}" fill-opacity="0.86"/>
          <rect x="203" y="33" width="42" height="26" rx="5.5" fill="${C.surface2}" stroke="${C.line}" stroke-width="1.2" stroke-dasharray="3 2"/>
          <path d="M51 46 v-3 a4 4 0 0 1 8 0 v3" stroke="${C.surface}" stroke-width="1.8" fill="none"/>
          <rect x="49" y="46" width="12" height="8" rx="2" fill="${C.surface}"/>
          <path d="M123 72 v5 h76 v-5" stroke="${C.accent}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
          <line x1="200" y1="16" x2="200" y2="26" stroke="${C.g0}" stroke-width="2" stroke-linecap="round"/>
        `);

      case 'agent-evals':
        return svgEl(vb, cls, cardBg(C.ok, h) + `
          <g transform="translate(28, 18)">
            <rect x="0" y="0" width="112" height="10" rx="3.5" fill="${C.blue}" fill-opacity="0.82"/>
            <rect x="14" y="16" width="58" height="10" rx="3.5" fill="${C.accent}" fill-opacity="0.85"/>
            <rect x="42" y="32" width="68" height="10" rx="3.5" fill="${C.cyan}" fill-opacity="0.85"/>
            <rect class="il-move" x="62" y="48" width="42" height="10" rx="3.5" fill="${C.g0}" fill-opacity="0.85"/>
          </g>
          <line x1="164" y1="18" x2="164" y2="78" stroke="${C.line}" stroke-width="1.4"/>
          <line x1="180" y1="32" x2="246" y2="32" stroke="${C.accent}" stroke-width="2.4" stroke-linecap="round"/>
          <line x1="180" y1="26" x2="180" y2="38" stroke="${C.accent}" stroke-width="2"/>
          <line x1="246" y1="26" x2="246" y2="38" stroke="${C.accent}" stroke-width="2"/>
          <circle class="il-pulse" cx="216" cy="32" r="5.5" fill="${C.accent}"/>
          <circle cx="186" cy="60" r="7" fill="${C.ok}" fill-opacity="0.88"/>
          <circle cx="206" cy="60" r="7" fill="${C.ok}" fill-opacity="0.88"/>
          <circle cx="226" cy="60" r="7" fill="${C.ok}" fill-opacity="0.88"/>
          <circle cx="246" cy="60" r="7" fill="${C.g1}" fill-opacity="0.88"/>
        `);

      case 'agent-investigation':
        return svgEl(vb, cls, cardBg(C.cyan, h) + `
          <line x1="42" y1="30" x2="98" y2="48" stroke="${C.accent}" stroke-width="2"/>
          <line x1="42" y1="68" x2="98" y2="48" stroke="${C.blue}" stroke-width="2"/>
          <line x1="98" y1="48" x2="152" y2="26" stroke="${C.ok}" stroke-width="2.2"/>
          <line x1="98" y1="48" x2="154" y2="70" stroke="${C.g0}" stroke-width="1.8" stroke-dasharray="4 3"/>
          <line x1="152" y1="26" x2="210" y2="40" stroke="${C.cyan}" stroke-width="2"/>
          <circle cx="42" cy="30" r="6.5" fill="${C.blue}" fill-opacity="0.85"/>
          <circle cx="42" cy="68" r="6.5" fill="${C.accent}" fill-opacity="0.85"/>
          <circle cx="98" cy="48" r="8" fill="${C.cyan}" fill-opacity="0.32" stroke="${C.cyan}" stroke-width="2"/>
          <circle cx="152" cy="26" r="7" fill="${C.g3}" fill-opacity="0.85" stroke="${C.ok}" stroke-width="1.6"/>
          <circle cx="154" cy="70" r="6.5" fill="${C.surface}" stroke="${C.g0}" stroke-width="1.8" stroke-dasharray="3 2"/>
          <circle class="il-pulse" cx="210" cy="40" r="6.5" fill="${C.ok}" fill-opacity="0.85"/>
          <g class="il-move">
            <circle cx="100" cy="46" r="24" fill="${C.surface}" fill-opacity="0.22" stroke="${C.ink}" stroke-width="2.6"/>
            <path d="M84 36 A18 18 0 0 1 108 30" stroke="${C.surface}" stroke-width="2" stroke-linecap="round" opacity="0.8"/>
            <line x1="118" y1="64" x2="135" y2="81" stroke="${C.ink}" stroke-width="4.2" stroke-linecap="round"/>
          </g>
          <g transform="translate(198, 56)">
            <rect x="0" y="0" width="46" height="8" rx="3" fill="${C.g3}" fill-opacity="0.72"/>
            <rect x="0" y="13" width="32" height="8" rx="3" fill="${C.g1}" fill-opacity="0.72"/>
          </g>
        `);

      case 'agent-banking-qa':
        return svgEl(vb, cls, cardBg(C.blue, h) + `
          <g transform="translate(26, 22)">
            <rect x="0" y="0" width="82" height="54" rx="8" fill="${C.surface}" stroke="${C.line}" stroke-width="1.6"/>
            <rect x="0" y="0" width="82" height="14" rx="8" fill="${C.blue}" fill-opacity="0.22"/>
            <rect x="0" y="8" width="82" height="6" fill="${C.blue}" fill-opacity="0.22"/>
            <line x1="10" y1="7" x2="40" y2="7" stroke="${C.blue}" stroke-width="2.2" stroke-linecap="round"/>
            <rect x="10" y="21" width="36" height="6" rx="2.5" fill="${C.cyan}" fill-opacity="0.75"/>
            <rect x="52" y="21" width="20" height="6" rx="2.5" fill="${C.g3}" fill-opacity="0.85"/>
            <rect x="10" y="32" width="28" height="6" rx="2.5" fill="${C.accent}" fill-opacity="0.65"/>
            <rect x="46" y="32" width="26" height="6" rx="2.5" fill="${C.surface2}" stroke="${C.g0}" stroke-width="1.2" stroke-dasharray="3 2"/>
            <rect x="10" y="43" width="40" height="6" rx="2.5" fill="${C.blue}" fill-opacity="0.58"/>
            <rect x="56" y="43" width="16" height="6" rx="2.5" fill="${C.g1}" fill-opacity="0.85"/>
          </g>
          <path class="il-move" d="M110 49 H128" stroke="${C.accent}" stroke-width="2" stroke-dasharray="3 2"/>
          <g>
            <path d="M132 28 h80 a11 11 0 0 1 11 11 v23 a11 11 0 0 1 -11 11 h-53 l-17 13 v-13 h-10 a11 11 0 0 1 -11 -11 v-23 a11 11 0 0 1 11 -11 z" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2" stroke-linejoin="round"/>
            <line x1="141" y1="43" x2="180" y2="43" stroke="${C.accent}" stroke-width="2.8" stroke-linecap="round"/>
            <line x1="141" y1="53" x2="170" y2="53" stroke="${C.blue}" stroke-width="2.4" stroke-linecap="round" opacity="0.78"/>
            <line x1="141" y1="62" x2="159" y2="62" stroke="${C.muted}" stroke-width="2.2" stroke-linecap="round" opacity="0.65"/>
          </g>
          <g class="il-pulse" transform="translate(198, 41)">
            <circle cx="24" cy="22" r="16" fill="${C.surface}" stroke="${C.ok}" stroke-width="2"/>
            <path d="M18.5 22 v-4 a5.5 5.5 0 0 1 11 0 v4" stroke="${C.ok}" stroke-width="2.1" fill="none" stroke-linecap="round"/>
            <rect x="16" y="21.5" width="16" height="11.5" rx="2.8" fill="${C.g3}" fill-opacity="0.88" stroke="${C.ok}" stroke-width="1.4"/>
            <circle cx="24" cy="27" r="1.9" fill="${C.surface}"/>
          </g>
        `);

      case 'agents':
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <circle cx="140" cy="48" r="24" stroke="${C.line}" stroke-width="1.5" stroke-dasharray="4 3" fill="none"/>
          <line x1="140" y1="22" x2="88" y2="68" stroke="${C.accent}" stroke-width="2" stroke-dasharray="4 3"/>
          <line x1="140" y1="22" x2="192" y2="68" stroke="${C.accent}" stroke-width="2" stroke-dasharray="4 3"/>
          <line x1="88" y1="68" x2="192" y2="68" stroke="${C.line}" stroke-width="2"/>
          <circle class="il-pulse" cx="140" cy="22" r="12" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="2.4"/>
          <circle cx="140" cy="22" r="5" fill="${C.accent}"/>
          <circle cx="88" cy="68" r="10" fill="${C.g3}" fill-opacity="0.32" stroke="${C.ok}" stroke-width="2"/>
          <circle cx="192" cy="68" r="10" fill="${C.g1}" fill-opacity="0.35" stroke="${C.g1}" stroke-width="2"/>
        `);

      case 'streaming-features':
        return svgEl(vb, cls, cardBg(C.cyan, h) + `
          <path d="M22 30 Q74 16 132 30 T254 28" stroke="${C.cyan}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
          <path d="M22 50 Q78 36 136 50 T254 48" stroke="${C.blue}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
          <path d="M22 70 Q82 56 140 70 T254 68" stroke="${C.g3}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
          <rect x="44" y="18" width="58" height="60" rx="6" fill="${C.accent}" fill-opacity="0.08" stroke="${C.accent}" stroke-width="1.5" stroke-dasharray="4 2"/>
          <rect x="114" y="18" width="58" height="60" rx="6" fill="${C.cyan}" fill-opacity="0.08" stroke="${C.cyan}" stroke-width="1.5" stroke-dasharray="4 2"/>
          <line x1="196" y1="14" x2="196" y2="82" stroke="${C.g0}" stroke-width="2.2" stroke-dasharray="4 3"/>
          <circle cx="62" cy="24" r="4.5" fill="${C.cyan}"/>
          <circle cx="86" cy="43" r="4.5" fill="${C.blue}"/>
          <circle class="il-move" cx="142" cy="50" r="5" fill="${C.accent}"/>
          <circle cx="156" cy="68" r="4.5" fill="${C.g3}"/>
          <circle class="il-pulse" cx="228" cy="48" r="5.5" fill="${C.g0}" stroke="${C.surface}" stroke-width="1.4"/>
        `);

      default:
        return svgEl(vb, cls, cardBg(C.accent, h) + `
          <circle cx="54" cy="${44 + j(0)}" r="10" fill="${C.accent}" fill-opacity="0.32" stroke="${C.accent}" stroke-width="2"/>
          <circle cx="136" cy="${54 - j(1)}" r="11" fill="${C.g3}" fill-opacity="0.35" stroke="${C.g3}" stroke-width="2"/>
          <circle class="il-pulse" cx="218" cy="${40 + j(2)}" r="10" fill="${C.g0}" fill-opacity="0.35" stroke="${C.g0}" stroke-width="2"/>
          <path d="M64 ${44 + j(0)} Q96 16 125 ${54 - j(1)} T208 ${40 + j(2)}" stroke="${C.accent}" stroke-width="2.4"/>
        `);
    }
  }

  function buildThumbSvg(key, h, j) {
    const vb = '0 0 74 58';
    const cls = 'blog-thumb-svg';

    switch (key) {
      case 'agents':
        return svgEl(vb, cls, `
          <line x1="37" y1="16" x2="18" y2="42" stroke="${C.line}" stroke-width="1.8"/>
          <line x1="37" y1="16" x2="56" y2="42" stroke="${C.line}" stroke-width="1.8"/>
          <line x1="18" y1="42" x2="56" y2="42" stroke="${C.accent}" stroke-width="1.6" stroke-dasharray="3 2"/>
          <circle class="il-pulse" cx="37" cy="16" r="7" fill="${C.accent}"/>
          <circle cx="18" cy="42" r="5.5" fill="${C.g3}"/>
          <circle cx="56" cy="42" r="5.5" fill="${C.g1}"/>
        `);

      case 'frontier-plot':
        return svgEl(vb, cls, `
          <line x1="12" y1="48" x2="62" y2="48" stroke="${C.line}" stroke-width="1.5"/>
          <line x1="12" y1="48" x2="12" y2="10" stroke="${C.line}" stroke-width="1.5"/>
          <path d="M16 42 Q32 16 58 14" stroke="${C.accent}" stroke-dasharray="3 2" stroke-width="1.8"/>
          <circle cx="24" cy="36" r="4" fill="${C.g0}"/>
          <circle cx="38" cy="24" r="4" fill="${C.g0}"/>
          <circle class="il-pulse" cx="58" cy="14" r="4.8" fill="${C.blue}"/>
        `);

      case 'inference-flow':
      case 'paged-kv':
        return svgEl(vb, cls, `
          <rect x="8" y="13" width="16" height="32" rx="4" fill="${C.accent}" fill-opacity="0.3" stroke="${C.accent}" stroke-width="1.4"/>
          <rect x="29" y="13" width="16" height="14" rx="3.5" fill="${C.cyan}" fill-opacity="0.85"/>
          <rect x="29" y="31" width="16" height="14" rx="3.5" fill="${C.g2}" fill-opacity="0.85"/>
          <rect class="il-move" x="50" y="19" width="14" height="20" rx="3.5" fill="${C.g3}" fill-opacity="0.9"/>
        `);

      case 'vram-budget':
        return svgEl(vb, cls, `
          <rect x="8" y="19" width="58" height="20" rx="5" fill="${C.surface}" stroke="${C.line}" stroke-width="1.4"/>
          <rect x="11" y="22" width="24" height="14" rx="3.5" fill="${C.accent}"/>
          <rect class="il-move" x="38" y="22" width="18" height="14" rx="3.5" fill="${C.g3}"/>
        `);

      case 'mesh':
        return svgEl(vb, cls, `
          <rect x="12" y="15" width="16" height="28" rx="4" fill="${C.cyan}" fill-opacity="0.25" stroke="${C.cyan}" stroke-width="1.6"/>
          <path class="il-move" d="M28 29 H46" stroke="${C.accent}" stroke-width="2" stroke-dasharray="3 2"/>
          <circle class="il-pulse" cx="54" cy="29" r="8" fill="${C.accentSoft}" stroke="${C.accent}" stroke-width="1.8"/>
        `);

      default:
        return svgEl(vb, cls, `
          <path d="M10 ${38 + j(0) * 0.4} Q34 ${12 + j(1) * 0.5} 64 ${28 - j(2) * 0.4}" stroke="${C.accent}" stroke-width="2.2" fill="none"/>
          <circle class="il-pulse" cx="50" cy="24" r="4.8" fill="${C.g0}"/>
          <circle cx="22" cy="34" r="4.2" fill="${C.g3}"/>
        `);
    }
  }

  /* ==================== LEARNING PATHS ==================== */

  const LEARNING_PATHS = [
    {
      id: 'transformers',
      label: 'Transformers & LLMs',
      steps: [
        { path: 'notebooks/attention-transformer/', tag: '01 · Start here' },
        { path: 'notebooks/rope/', tag: '02 · Positions' },
        { path: '3d/transformer/', tag: '03 · 3D model' },
        { path: 'notebooks/nanogpt-from-scratch/', tag: '04 · Train in NumPy' }
      ]
    },
    {
      id: 'inference',
      label: 'Inference & vLLM',
      steps: [
        { path: 'notebooks/kv-cache/', tag: '01 · Start here' },
        { path: 'explainers/llm-inference-visualized/', tag: '02 · Core mechanics' },
        { path: 'explainers/vllm-memory/visual/', tag: '03 · Paged memory' },
        { path: 'explainers/torch-compile-cuda-graphs/', tag: '04 · Compile & graphs' },
        { path: 'tools/vllm-model-chooser/', tag: '05 · Size your GPU' }
      ]
    },
    {
      id: 'classical',
      label: 'Classical ML',
      steps: [
        { path: 'explainers/classical-ml/linear-regression/', tag: '01 · Start here' },
        { path: 'explainers/classical-ml/decision-trees/', tag: '02 · Splits' },
        { path: 'explainers/classical-ml/gradient-boosting/', tag: '03 · Boosting' },
        { path: 'explainers/classical-ml/validation/', tag: '04 · Splits & leaks' }
      ]
    },
    {
      id: 'gpu',
      label: 'Scale Models Across GPUs',
      steps: [
        { path: 'explainers/number-formats-visualized/', tag: '01 · Start here' },
        { path: '3d/matmul-cube-3d/', tag: '02 · 3D tiling' },
        { path: 'explainers/gpu-stack-visualized/', tag: '03 · Silicon stack' },
        { path: '3d/gpu-collectives/', tag: '04 · Collectives in 3D' },
        { path: 'explainers/llm-training-visualized/', tag: '05 · Distributed training' },
        { path: 'explainers/llm-serving-visualized/', tag: '06 · Multi-GPU serving' },
        { path: 'explainers/load-testing-visualized/', tag: '07 · Tail latency' }
      ]
    },
    {
      id: 'rag',
      label: 'Search and Recommendation Systems',
      steps: [
        { path: 'explainers/rag-visualized/', tag: '01 · Start here' },
        { path: 'explainers/vector-indexes-visualized/', tag: '02 · Vector indexes' },
        { path: 'explainers/hybrid-search-visualized/', tag: '03 · Hybrid search' },
        { path: 'system-design/real-time-ranking/', tag: '04 · Real-time ranking' },
        { path: 'system-design/image-recommendation/', tag: '05 · Visual recs' },
        { path: 'explainers/classical-ml/ranking/', tag: '06 · Learning to rank' },
        { path: 'explainers/online-experiments-visualized/', tag: '07 · Online experiments' }
      ]
    },
    {
      id: 'agents',
      label: 'Build Reliable AI Agents',
      steps: [
        { path: 'explainers/agentic-ai-visualized/', tag: '01 · Start here' },
        { path: 'explainers/agent-context-management-visualized/', tag: '02 · Context management' },
        { path: 'explainers/agent-tools-skills-visualized/', tag: '03 · Tools & skills' },
        { path: 'explainers/data-access-for-agents-visualized/', tag: '04 · Data access' },
        { path: 'explainers/agent-memory-visualized/', tag: '05 · Memory' },
        { path: 'explainers/agent-guardrails-access-visualized/', tag: '06 · Guardrails & access' },
        { path: 'explainers/agent-checkpointing-visualized/', tag: '07 · Checkpointing & replay' },
        { path: 'explainers/agent-evals-observability-visualized/', tag: '08 · Evals & observability' },
        { path: 'system-design/investigation-agent/', tag: '09 · Investigation agent' },
        { path: 'system-design/banking-qa-chatbot/', tag: '10 · Enterprise banking Q&A' },
        { path: 'blog/2026-11-17-agentic-system-design/', tag: '11 · Design patterns' }
      ]
    },
    {
      id: 'prod-ml',
      label: 'Operate Production ML',
      steps: [
        { path: 'explainers/rules-of-ml-visualized/', tag: '01 · Start here' },
        { path: 'explainers/streaming-features-visualized/', tag: '02 · Fresh features' },
        { path: 'explainers/online-experiments-visualized/', tag: '03 · Online experiments' },
        { path: 'explainers/load-testing-visualized/', tag: '04 · Tail latency' }
      ]
    }
  ];

  /* ==================== 3D KNOWLEDGE MAP (PLAIN CANVAS) ==================== */

  const mqPhone = window.matchMedia ? window.matchMedia('(max-width: 767px)') : null;
  const isPhoneViewport = () => Boolean(mqPhone && mqPhone.matches);

  function createKnowledgeMap(allItems, categories, callbacks) {
    if (isPhoneViewport()) return null;
    const viewport = document.getElementById('kmap-viewport');
    const canvas = document.getElementById('kmap-canvas');
    const hudEl = viewport ? viewport.querySelector('.kmap-hud') : null;
    const tip = document.getElementById('kmap-tip');
    const tipMeta = document.getElementById('kmap-tip-meta');
    const tipTitle = document.getElementById('kmap-tip-title');
    const tipOpen = document.getElementById('kmap-tip-open');
    const metaLabel = document.getElementById('kmap-meta');
    const fallbackEl = document.getElementById('kmap-fallback');
    const btn3d = document.getElementById('kmap-mode-3d');
    const btn2d = document.getElementById('kmap-mode-2d');
    const btnReset = document.getElementById('kmap-reset');
    const btnClearFilters = document.getElementById('kmap-clear-filters');

    if (!viewport || !canvas) return null;

    let ctx = null;
    try {
      ctx = canvas.getContext('2d');
    } catch (e) {
      ctx = null;
    }

    if (!ctx) {
      canvas.hidden = true;
      fallbackEl.hidden = false;
      fallbackEl.textContent = allItems.length + ' resources indexed across explainers, notebooks, 3D, system design, tools, writing, and interview prep.';
      return null;
    }

    const mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    let reducedMotion = !!(mqReduce && mqReduce.matches);

    function readPalette() {
      const cs = getComputedStyle(document.documentElement);
      const get = (k, fb) => (cs.getPropertyValue(k) || fb).trim() || fb;
      return {
        bg: get('--site-bg', '#f6f5f9'),
        surface: get('--site-surface', '#ffffff'),
        ink: get('--site-ink', '#1c1a2b'),
        muted: get('--hm-muted-strong', '#4e4a63'),
        lbl_muted: get('--hm-muted-strong', '#4e4a63'),
        line: get('--site-line', '#e2dfeb'),
        accent: get('--site-accent', '#6a4fd0'),
        g0: get('--hm-g0', '#d95c2d'),
        g1: get('--hm-g1', '#a67b00'),
        g2: get('--hm-g2', '#c7569c'),
        g3: get('--hm-g3', '#21946e'),
        g4: get('--hm-g4', '#d94668'),
        g5: get('--hm-g5', '#c026d3'),
        g6: get('--hm-g6', '#6d880a'),
        cyan: get('--hm-cyan', '#0a8da3'),
        blue: get('--hm-blue', '#4a66f7'),
        lbl_accent: get('--hm-lbl-accent', '#5539c4'),
        lbl_g0: get('--hm-lbl-g0', '#b83d28'),
        lbl_g1: get('--hm-lbl-g1', '#8f5c00'),
        lbl_g2: get('--hm-lbl-g2', '#9e2d74'),
        lbl_g3: get('--hm-lbl-g3', '#156e4f'),
        lbl_g4: get('--hm-lbl-g4', '#b8254a'),
        lbl_g5: get('--hm-lbl-g5', '#9219a3'),
        lbl_g6: get('--hm-lbl-g6', '#4d6405'),
        lbl_cyan: get('--hm-lbl-cyan', '#087387'),
        lbl_blue: get('--hm-lbl-blue', '#3249c7')
      };
    }

    let pal = readPalette();

    const CLUSTER_DEFS = (categories || []).map(c => {
      const ck = c.colorKey || 'accent';
      return {
        id: c.id,
        label: c.shortTitle || c.title,
        title: c.title,
        colorKey: ck,
        lblKey: 'lbl_' + ck
      };
    });
    const validClusterIds = new Set(CLUSTER_DEFS.map(c => c.id));

    function assignCluster(item) {
      const topics = Array.isArray(item.topics) ? item.topics : [];
      if (topics.length && validClusterIds.has(topics[0])) {
        return topics[0];
      }
      return 'other';
    }

    // Build normalized 3D cluster centroids on a wide horizontal ring with subtle vertical stagger
    const clusters = {};
    CLUSTER_DEFS.forEach((c, idx) => {
      const ang = (idx / Math.max(1, CLUSTER_DEFS.length)) * Math.PI * 2 - Math.PI / 2;
      const elev = (idx % 2 === 0 ? 1 : -1) * 0.055;
      const R3 = 0.84;
      const cx = Math.cos(ang) * R3;
      const cy = elev;
      const cz = Math.sin(ang) * R3;

      clusters[c.id] = {
        id: c.id,
        label: c.label,
        title: c.title,
        colorKey: c.colorKey,
        lblKey: c.lblKey,
        cx, cy, cz,
        x2d: 0, y2d: 0,
        items: []
      };
    });
    clusters.other = {
      id: 'other',
      label: 'General',
      title: 'General',
      colorKey: 'muted',
      lblKey: 'lbl_muted',
      cx: 0, cy: 0, cz: 0,
      x2d: 0, y2d: 0,
      items: []
    };

    const nodes = allItems.map((item, idx) => {
      const cid = assignCluster(item);
      const cl = clusters[cid];
      const n = {
        idx,
        item,
        id: item.path,
        clusterId: cid,
        colorKey: cl.colorKey,
        lblKey: cl.lblKey,
        tags: new Set((item.tags || []).map(t => t.toLowerCase())),
        x3: 0, y3: 0, z3: 0,
        x2: 0, y2: 0,
        sx: 0, sy: 0, sr: 6, depth: 0, alpha: 1
      };
      cl.items.push(n);
      return n;
    });

    // Position nodes inside each cluster and normalize uniformly within unit radius
    Object.keys(clusters).forEach((cid) => {
      const cl = clusters[cid];
      const list = cl.items;
      const count = list.length;
      const spread3XZ = Math.min(0.19, 0.08 + count * 0.009);
      const spread3Y = Math.min(0.10, 0.045 + count * 0.0045);
      list.forEach((n, k) => {
        const t = (k + 0.5) / Math.max(1, count);
        const phi = Math.acos(1 - 2 * t);
        const theta = Math.PI * (1 + Math.sqrt(5)) * k;
        const rFrac = 0.42 + 0.58 * Math.sqrt(t);
        n.x3 = cl.cx + spread3XZ * rFrac * Math.sin(phi) * Math.cos(theta);
        n.y3 = cl.cy + spread3Y * rFrac * Math.cos(phi);
        n.z3 = cl.cz + spread3XZ * rFrac * Math.sin(phi) * Math.sin(theta);
      });
    });

    // Normalize uniformly so shapes are never distorted and rotation fills the viewport predictably
    let maxR = 0.001;
    nodes.forEach(n => {
      maxR = Math.max(maxR, Math.hypot(n.x3, n.y3, n.z3));
    });
    const invMaxR = 1 / maxR;
    let maxY3 = 0.08;
    let maxXZ3 = 0.5;
    nodes.forEach(n => {
      n.x3 *= invMaxR;
      n.y3 *= invMaxR;
      n.z3 *= invMaxR;
      if (n.y3 > maxY3) maxY3 = n.y3;
      const rzx = Math.hypot(n.x3, n.z3);
      if (rzx > maxXZ3) maxXZ3 = rzx;
    });
    Object.keys(clusters).forEach(cid => {
      const cl = clusters[cid];
      cl.cx *= invMaxR;
      cl.cy *= invMaxR;
      cl.cz *= invMaxR;
    });

    let midX2 = 0;
    let midY2 = 0;
    let spanX2 = 1.6;
    let spanY2 = 1.0;
    let last2DAspect = -1;

    function layout2D(targetAspect) {
      const safeAspect = Math.max(1.2, Math.min(3.4, targetAspect || 2.0));
      if (Math.abs(safeAspect - last2DAspect) < 0.02) return;
      last2DAspect = safeAspect;
      pillSnapPending = true;

      const count = CLUSTER_DEFS.length;
      const rows2d = (count <= 10 || safeAspect >= 1.6) ? 2 : 3;
      const cols2d = Math.max(1, Math.ceil(count / rows2d));
      const halfH = 1.0;
      const halfW = safeAspect;
      const cellW = (2 * halfW) / cols2d;
      const cellH = (2 * halfH) / rows2d;
      const maxClusterR = Math.min(cellW, cellH) * 0.34;
      const stepX = cols2d > 1 ? ((2 * (halfW - maxClusterR)) / (cols2d - 1)) : 0;
      const stepY = rows2d > 1 ? ((2 * (halfH - maxClusterR)) / (rows2d - 1)) : 0;

      CLUSTER_DEFS.forEach((c, idx) => {
        const cl = clusters[c.id];
        const col = idx % cols2d;
        const row = Math.floor(idx / cols2d);
        const itemsInRow = (row === rows2d - 1) ? (count - row * cols2d) : cols2d;
        const rowStepX = itemsInRow > 1 && itemsInRow < cols2d
          ? ((2 * (halfW - maxClusterR)) / (itemsInRow - 1))
          : stepX;
        cl.x2d = itemsInRow > 1 ? (col - (itemsInRow - 1) / 2) * rowStepX : 0;
        cl.y2d = rows2d > 1 ? (row - (rows2d - 1) / 2) * stepY : 0;
      });
      if (clusters.other) {
        clusters.other.x2d = 0;
        clusters.other.y2d = 0;
      }

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      Object.keys(clusters).forEach((cid) => {
        const cl = clusters[cid];
        const list = cl.items;
        const nCount = list.length;
        if (!nCount) return;
        const spread2 = Math.min(maxClusterR, Math.max(0.08, 0.08 + nCount * 0.015) * (maxClusterR / 0.24));
        list.forEach((n, k) => {
          const t = (k + 0.5) / Math.max(1, nCount);
          const a2 = k * 2.39996;
          const r2 = nCount === 1 ? 0 : spread2 * Math.sqrt(t);
          n.x2 = cl.x2d + Math.cos(a2) * r2;
          n.y2 = cl.y2d + Math.sin(a2) * r2;
          if (n.x2 < minX) minX = n.x2;
          if (n.x2 > maxX) maxX = n.x2;
          if (n.y2 < minY) minY = n.y2;
          if (n.y2 > maxY) maxY = n.y2;
        });
      });

      if (!isFinite(minX)) { minX = -halfW; maxX = halfW; minY = -halfH; maxY = halfH; }
      midX2 = (minX + maxX) * 0.5;
      midY2 = (minY + maxY) * 0.5;
      spanX2 = Math.max(0.2, maxX - minX);
      spanY2 = Math.max(0.2, maxY - minY);
    }

    // Tag-sharing edges
    const edges = [];
    const edgeSet = new Set();
    const deg = new Array(nodes.length).fill(0);
    const IGNORED_TAGS = new Set(['llm', 'ai']);

    for (let i = 0; i < nodes.length; i++) {
      const candidates = [];
      for (let j = i + 1; j < nodes.length; j++) {
        let shared = 0;
        nodes[i].tags.forEach(tag => {
          if (!IGNORED_TAGS.has(tag) && nodes[j].tags.has(tag)) shared++;
        });
        if (shared > 0) {
          const cross = nodes[i].clusterId !== nodes[j].clusterId ? 1 : 0;
          candidates.push({ j, score: shared * 2 + cross });
        }
      }
      candidates.sort((a, b) => b.score - a.score);
      for (let c = 0; c < candidates.length && deg[i] < 3; c++) {
        const j = candidates[c].j;
        if (deg[j] >= 4) continue;
        const key = i + ':' + j;
        if (edgeSet.has(key)) continue;
        edgeSet.add(key);
        edges.push({ a: nodes[i], b: nodes[j], phase: (hashStr(key) % 100) / 100 });
        deg[i]++;
        deg[j]++;
      }
    }

    function countVisibleEdges(filterSet) {
      if (!filterSet) return edges.length;
      let count = 0;
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (filterSet.has(e.a.id) && filterSet.has(e.b.id)) count++;
      }
      return count;
    }

    function updateMetaLabel(filterSet) {
      if (!metaLabel) return;
      const totalNodes = nodes.length;
      const totalEdges = edges.length;
      if (!filterSet) {
        metaLabel.textContent =
          totalNodes + (totalNodes === 1 ? ' resource' : ' resources') +
          ' · ' +
          totalEdges + (totalEdges === 1 ? ' connection' : ' connections');
        return;
      }
      let matchedNodes = 0;
      for (let i = 0; i < nodes.length; i++) {
        if (filterSet.has(nodes[i].id)) matchedNodes++;
      }
      const visibleEdges = countVisibleEdges(filterSet);
      metaLabel.textContent =
        matchedNodes + ' of ' + totalNodes + ' resources' +
        ' · ' +
        visibleEdges + (visibleEdges === 1 ? ' connection' : ' connections');
    }

    updateMetaLabel(null);

    let mode = '3d';
    let morph = 1;
    let targetMorph = 1;
    let yaw = 0.5;
    let pitch = 0.28;
    let zoom = 1;
    let velYaw = 0;
    let velPitch = 0;
    let dragging = null;
    let hovered = null;
    let pinned = null;
    let kbIdx = -1;
    let activeFilterSet = null;
    let activePathIds = null;
    let inView = true;
    let rafId = 0;
    let lastTime = 0;
    let animT = 0;
    let width = 600;
    let height = 350;
    let hudTopPad = 50;
    const pillState = new Map();
    const PILL_ANG_OFFSETS = [0, 0.45, -0.45, 0.9, -0.9, 1.45, -1.45, 2.1, -2.1];
    const PILL_POS_K = 7.5;
    const PILL_ALPHA_K = 5.5;
    const PILL_HYSTERESIS = 4.5;
    const PILL_MAX_STEP = 9.5;
    const PILL_MARGIN = 10;
    const PILL_ANG_COS = [1, 0.7071, 0, -0.7071, -1, -0.7071, 0, 0.7071];
    const PILL_ANG_SIN = [0, 0.7071, 1, 0.7071, 0, -0.7071, -1, -0.7071];
    let pillSnapPending = true;
    let lastPillW = 0;
    let lastPillH = 0;

    function measureHudTopPad() {
      if (!hudEl) {
        hudTopPad = 50;
        return hudTopPad;
      }
      const h = hudEl.offsetHeight || 0;
      const topOff = hudEl.offsetTop || 10;
      hudTopPad = h > 0 ? Math.max(50, Math.ceil(topOff + h + 8)) : 50;
      return hudTopPad;
    }

    function getUsableBounds() {
      const topPad = hudTopPad + 10;
      const botPad = 24;
      const sidePad = Math.max(44, Math.min(92, Math.round(width * 0.065)));
      const usableW = Math.max(180, width - sidePad * 2);
      const usableH = Math.max(120, height - topPad - botPad);
      return { topPad, botPad, sidePad, usableW, usableH };
    }

    function resize() {
      if (isPhoneViewport()) return;
      const rect = viewport.getBoundingClientRect();
      const nextW = Math.max(260, Math.round(rect.width));
      const nextH = Math.max(220, Math.round(rect.height));
      if (!lastPillW || Math.abs(nextW - lastPillW) > 24 || Math.abs(nextH - lastPillH) > 24) {
        pillSnapPending = true;
      }
      width = nextW;
      height = nextH;
      lastPillW = width;
      lastPillH = height;
      measureHudTopPad();
      const b = getUsableBounds();
      layout2D(b.usableW / b.usableH);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawOnce();
    }

    function rotatePoint(x, y, z, cy, sy, cp, sp) {
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      return [x1, y2, z2];
    }

    const CAM_D = 3.6;
    const TAN_SCALE = Math.sqrt(CAM_D * CAM_D - 1);
    const REST_PITCH = 0.28;

    // Precompute normalized 3D projected envelope so nodes fill the panel centered without clipping
    let minPx = Infinity, maxPx = -Infinity, minPy = Infinity, maxPy = -Infinity;
    const yawSamples = 24;
    const cpRest = Math.cos(REST_PITCH), spRest = Math.sin(REST_PITCH);
    for (let s = 0; s < yawSamples; s++) {
      const a = (s / yawSamples) * Math.PI * 2;
      const cya = Math.cos(a), sya = Math.sin(a);
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const [rx, ry, rz] = rotatePoint(n.x3, n.y3, n.z3, cya, sya, cpRest, spRest);
        const ps = TAN_SCALE / Math.max(0.7, CAM_D + rz);
        const px = rx * ps;
        const py = ry * ps;
        if (px < minPx) minPx = px;
        if (px > maxPx) maxPx = px;
        if (py < minPy) minPy = py;
        if (py > maxPy) maxPy = py;
      }
    }
    if (!isFinite(minPx)) { minPx = -0.9; maxPx = 0.9; minPy = -0.4; maxPy = 0.4; }
    const midPx = (minPx + maxPx) * 0.5;
    const midPy = (minPy + maxPy) * 0.5;
    const spanPx = Math.max(0.2, maxPx - minPx);
    const spanPy = Math.max(0.2, maxPy - minPy);

    layout2D(1.9);

    function getViewportMetrics() {
      const { topPad, botPad, sidePad, usableW, usableH } = getUsableBounds();
      const cx = width * 0.5;
      const cy = topPad + usableH * 0.5;
      const rawFitX = ((usableW * 0.88) / spanPx) * zoom;
      const rawFitY = ((usableH * 0.86) / spanPy) * zoom;
      const MAX_FIT_RATIO = 1.18;
      let fitX = rawFitX;
      let fitY = rawFitY;
      if (fitX > fitY * MAX_FIT_RATIO) fitX = fitY * MAX_FIT_RATIO;
      else if (fitY > fitX * MAX_FIT_RATIO) fitY = fitX * MAX_FIT_RATIO;
      const scale2 = Math.min((usableW * 0.88) / spanX2, (usableH * 0.86) / spanY2) * zoom;
      const scale2X = scale2;
      const scale2Y = scale2;
      return { topPad, botPad, sidePad, usableW, usableH, cx, cy, fitX, fitY, scale2X, scale2Y };
    }

    function project(x3, y3, z3, x2, y2, cy, sy, cp, sp, mtr) {
      const [rx, ry, rz] = rotatePoint(x3, y3, z3, cy, sy, cp, sp);
      const pScale = TAN_SCALE / Math.max(0.7, CAM_D + rz);
      const ux3 = rx * pScale - midPx;
      const uy3 = ry * pScale - midPy;
      const p3x = mtr.cx + ux3 * mtr.fitX;
      const p3y = mtr.cy + uy3 * mtr.fitY;

      const ux2 = x2 - midX2;
      const uy2 = y2 - midY2;
      const p2x = mtr.cx + ux2 * mtr.scale2X;
      const p2y = mtr.cy + uy2 * mtr.scale2Y;

      const m = morph;
      return {
        sx: p2x + (p3x - p2x) * m,
        sy: p2y + (p3y - p2y) * m,
        ux: ux2 + (ux3 - ux2) * m,
        uy: uy2 + (uy3 - uy2) * m,
        pScale: 1 + (pScale - 1) * m,
        depth: rz * m
      };
    }

    function showTip(node, isPinned) {
      if (!node) {
        tip.hidden = true;
        tip.classList.remove('is-pinned');
        return;
      }
      tipMeta.textContent = clusters[node.clusterId].label + ' · ' + (FORMAT_LABELS[node.item._section] || node.item.kind || '');
      tipTitle.textContent = node.item.title;
      tipOpen.href = node.item.path;
      if (node.item.external) {
        tipOpen.target = '_blank';
        tipOpen.rel = 'noopener';
      } else {
        tipOpen.removeAttribute('target');
        tipOpen.removeAttribute('rel');
      }
      tip.hidden = false;
      if (isPinned) {
        tip.classList.add('is-pinned');
        tip.style.left = '';
        tip.style.top = '';
      } else {
        tip.classList.remove('is-pinned');
        const clampedX = Math.max(135, Math.min(width - 135, node.sx));
        const clampedY = Math.max(96, Math.min(height - 20, node.sy - 16));
        tip.style.left = clampedX + 'px';
        tip.style.top = clampedY + 'px';
      }
    }

    function drawFrame(now) {
      if (isPhoneViewport()) {
        rafId = 0;
        return;
      }
      if (!lastTime) lastTime = now;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (Math.abs(targetMorph - morph) > 0.002) {
        morph += (targetMorph - morph) * Math.min(1, dt * 10);
      } else {
        morph = targetMorph;
      }

      if (!dragging) {
        yaw += velYaw;
        pitch += velPitch;
        velYaw *= 0.92;
        velPitch *= 0.92;
        if (!reducedMotion && !hovered && !pinned && morph > 0.25 && document.activeElement !== canvas) {
          yaw += 0.22 * dt;
        }
      }
      pitch = Math.max(-0.95, Math.min(0.95, pitch));

      if (!reducedMotion) {
        animT += dt;
      }

      render(dt);

      const needsAnim = !reducedMotion || Math.abs(targetMorph - morph) > 0.002 || Math.abs(velYaw) > 0.0004 || Math.abs(velPitch) > 0.0004;
      if (inView && !document.hidden && needsAnim) {
        rafId = requestAnimationFrame(drawFrame);
      } else {
        rafId = 0;
      }
    }

    function ensureLoop() {
      if (!rafId && inView && !document.hidden && !isPhoneViewport()) {
        lastTime = 0;
        rafId = requestAnimationFrame(drawFrame);
      }
    }

    function drawOnce() {
      render(0);
      ensureLoop();
    }

    function drawReferenceFloor(mtr, cy, sy, cp, sp) {
      if (morph < 0.06) return;
      ctx.save();
      const floorY = Math.min(0.32, maxY3 + 0.04);
      const outerR = Math.max(0.5, maxXZ3 * 0.92);
      const rings = [outerR * 0.58, outerR];
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = 1;

      // Concentric floor circles
      rings.forEach((rad, ri) => {
        ctx.globalAlpha = (ri === 1 ? 0.34 : 0.22) * morph;
        ctx.beginPath();
        const steps = 56;
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const p = project(Math.cos(a) * rad, floorY, Math.sin(a) * rad, 0, 0, cy, sy, cp, sp, mtr);
          if (i === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        ctx.stroke();
      });

      // Radial floor spokes
      ctx.globalAlpha = 0.2 * morph;
      for (let s = 0; s < 4; s++) {
        const a = (s / 4) * Math.PI;
        const pA = project(Math.cos(a) * outerR, floorY, Math.sin(a) * outerR, 0, 0, cy, sy, cp, sp, mtr);
        const pB = project(-Math.cos(a) * outerR, floorY, -Math.sin(a) * outerR, 0, 0, cy, sy, cp, sp, mtr);
        ctx.beginPath();
        ctx.moveTo(pA.sx, pA.sy);
        ctx.lineTo(pB.sx, pB.sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    function placeClusterPills(mtr, cy, sy, cp, sp, dt) {
      const placed = [];
      ctx.save();
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';

      const pillH = 21;
      const dotR = 3.2;
      const snapAll = reducedMotion || pillSnapPending;
      const posFactor = snapAll ? 1 : (dt > 0 ? 1 - Math.exp(-dt * PILL_POS_K) : 0);
      const alphaFactor = snapAll ? 1 : Math.min(0.13, dt > 0 ? 1 - Math.exp(-dt * PILL_ALPHA_K) : 0);

      const roundRectPath = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      };

      const clearOfNodes = (rx, ry, rw, rh) => {
        let minClear = Infinity;
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const nx = Math.max(rx, Math.min(n.sx, rx + rw));
          const ny = Math.max(ry, Math.min(n.sy, ry + rh));
          const d = Math.hypot(n.sx - nx, n.sy - ny) - (n.sr + 6);
          if (d < minClear) minClear = d;
        }
        return minClear;
      };

      const rectSep = (rx, ry, rw, rh, p) => {
        const sepX = Math.max(p.x - (rx + rw), rx - (p.x + p.w));
        const sepY = Math.max(p.y - (ry + rh), ry - (p.y + p.h));
        return (sepX < 0 && sepY < 0)
          ? Math.max(sepX, sepY)
          : Math.hypot(Math.max(0, sepX), Math.max(0, sepY));
      };

      const clearOfPills = (rx, ry, rw, rh, unplacedList) => {
        let minClear = Infinity;
        for (let i = 0; i < placed.length; i++) {
          const d = rectSep(rx, ry, rw, rh, placed[i]);
          if (d < minClear) minClear = d;
        }
        if (unplacedList) {
          for (let i = 0; i < unplacedList.length; i++) {
            const d = rectSep(rx, ry, rw, rh, unplacedList[i]);
            if (d < minClear) minClear = d;
          }
        }
        return minClear;
      };

      const findClearPos = (rx, ry, prevX, prevY, w, h, minX, maxX, minY, maxY, hasPrev, unplacedList) => {
        const boundMinY = minY;
        const cx0 = Math.max(minX, Math.min(maxX, rx));
        const cy0 = Math.max(boundMinY, Math.min(maxY, ry));
        if (clearOfPills(cx0, cy0, w, h, unplacedList) >= 1.0 && clearOfNodes(cx0, cy0, w, h) >= 0) return [cx0, cy0];

        let bestX = cx0;
        let bestY = cy0;
        let bestCost = Infinity;

        const evalCand = (tx, ty) => {
          const x = Math.max(minX, Math.min(maxX, tx));
          const y = Math.max(boundMinY, Math.min(maxY, ty));
          const pc = clearOfPills(x, y, w, h, unplacedList);
          const nc = clearOfNodes(x, y, w, h);
          const step = hasPrev ? Math.hypot(x - prevX, y - prevY) : 0;
          const stepPen = (hasPrev && step > 10.5) ? (step - 10.5) * 80 : 0;
          const pillPen = pc < 0 ? -pc * 400 : (pc < 1.0 ? (1.0 - pc) * 20 : 0);
          const nodePen = nc < 0 ? -nc * 4 : 0;
          const cost = pillPen + stepPen + nodePen + Math.hypot(x - cx0, y - cy0) * 0.4;
          if (cost < bestCost) {
            bestCost = cost;
            bestX = x;
            bestY = y;
          }
        };

        evalCand(cx0, cy0);
        if (hasPrev) evalCand(prevX, prevY);

        for (let i = 0; i < placed.length; i++) {
          const p = placed[i];
          const ox = Math.min(cx0 + w, p.x + p.w) - Math.max(cx0, p.x);
          const oy = Math.min(cy0 + h, p.y + p.h) - Math.max(cy0, p.y);
          if (ox > -2 && oy > -2) {
            evalCand(p.x - w - 2, cy0);
            evalCand(p.x + p.w + 2, cy0);
            evalCand(cx0, p.y - h - 2);
            evalCand(cx0, p.y + p.h + 2);
          }
        }
        if (unplacedList) {
          for (let i = 0; i < unplacedList.length; i++) {
            const p = unplacedList[i];
            const ox = Math.min(cx0 + w, p.x + p.w) - Math.max(cx0, p.x);
            const oy = Math.min(cy0 + h, p.y + p.h) - Math.max(cy0, p.y);
            if (ox > -2 && oy > -2) {
              evalCand(p.x - w - 2, cy0);
              evalCand(p.x + p.w + 2, cy0);
              evalCand(cx0, p.y - h - 2);
              evalCand(cx0, p.y + p.h + 2);
            }
          }
        }

        const radii = hasPrev ? [3, 6, 9, 10.5] : [6, 14, 24, 36, 50, 66, 84];
        const baseCx = hasPrev ? prevX : cx0;
        const baseCy = hasPrev ? prevY : cy0;
        for (let ri = 0; ri < radii.length; ri++) {
          const rad = radii[ri];
          for (let ai = 0; ai < 8; ai++) {
            evalCand(baseCx + PILL_ANG_COS[ai] * rad, baseCy + PILL_ANG_SIN[ai] * rad);
          }
          if (bestCost < 25) break;
        }
        return [bestX, bestY];
      };

      const drawPill = (rx, ry, pillW, pillH, alpha, scale, cl) => {
        if (alpha <= 0.005) return;
        const r = pillH / 2;
        const scaled = scale < 0.999;
        if (scaled) {
          const cx = rx + pillW / 2;
          const cy = ry + pillH / 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(scale, scale);
          ctx.translate(-cx, -cy);
        }
        roundRectPath(rx, ry, pillW, pillH, r);
        ctx.fillStyle = pal.surface;
        ctx.globalAlpha = 0.92 * alpha;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = pal.line;
        ctx.globalAlpha = alpha;
        ctx.stroke();

        // Colored dot
        ctx.beginPath();
        ctx.arc(rx + 10, ry + pillH / 2, dotR, 0, Math.PI * 2);
        ctx.fillStyle = pal[cl.colorKey];
        ctx.globalAlpha = alpha;
        ctx.fill();

        // High-contrast label text
        ctx.fillStyle = pal[cl.lblKey];
        ctx.globalAlpha = alpha;
        ctx.textAlign = 'left';
        ctx.fillText(cl.label, rx + 17, ry + pillH / 2 + 0.5);
        if (scaled) {
          ctx.restore();
        }
      };

      const activeIds = new Set();
      const withProj = [];
      for (let i = 0; i < CLUSTER_DEFS.length; i++) {
        const cl = clusters[CLUSTER_DEFS[i].id];
        if (!cl.items.length) continue;
        const vis = activeFilterSet ? cl.items.filter(n => activeFilterSet.has(n.id)) : cl.items;
        if (!vis.length) continue;
        activeIds.add(cl.id);
        let sx = 0, sy = 0, depth = 0;
        for (let k = 0; k < vis.length; k++) {
          sx += vis[k].sx;
          sy += vis[k].sy;
          depth += vis[k].depth;
        }
        sx /= vis.length;
        sy /= vis.length;
        depth /= vis.length;
        let maxR = 14;
        for (let k = 0; k < vis.length; k++) {
          maxR = Math.max(maxR, Math.hypot(vis[k].sx - sx, vis[k].sy - sy) + vis[k].sr);
        }
        withProj.push({ cl, sx, sy, depth, maxR });
      }
      // Place front-most clusters first
      withProj.sort((a, b) => a.depth - b.depth);

      const unplacedList = [];

      for (let idx = 0; idx < withProj.length; idx++) {
        const { cl, sx, sy, depth, maxR } = withProj[idx];
        const tm = ctx.measureText(cl.label);
        const textW = Math.max(tm.width, tm.actualBoundingBoxRight || 0);
        const pillW = Math.ceil(textW + 24);
        const minX = PILL_MARGIN;
        const maxX = Math.max(minX, width - pillW - PILL_MARGIN);
        const minY = mtr.topPad;
        const maxY = Math.max(minY, height - pillH - PILL_MARGIN);

        let st = pillState.get(cl.id);
        if (!st) {
          st = {
            x: 0, y: 0, w: pillW, h: pillH,
            alpha: 0, scale: 0.92,
            hasPos: false, slotDa: -1, slotDist: -1,
            cl
          };
          pillState.set(cl.id, st);
        }
        st.w = pillW;
        st.h = pillH;
        st.cl = cl;

        const useStayBias = st.hasPos && !snapAll && st.alpha > 0.01;
        const vx = sx - mtr.cx;
        const vy = sy - mtr.cy;
        const baseAng = (Math.abs(vx) < 4 && Math.abs(vy) < 4) ? -Math.PI / 2 : Math.atan2(vy, vx);

        const d0 = maxR + 12;
        const d1 = maxR + 16 + pillW * 0.25;
        const d2 = maxR + 30 + pillW * 0.3;

        let bestRx = 0, bestRy = 0, bestDa = 0, bestDist = 0, bestScore = -Infinity;
        let prevRx = 0, prevRy = 0, prevScore = -Infinity, hasPrevSlot = false;

        unplacedList.length = 0;
        if (!snapAll) {
          for (let j = idx + 1; j < withProj.length; j++) {
            const ost = pillState.get(withProj[j].cl.id);
            if (ost && ost.hasPos && ost.alpha > 0.01) {
              unplacedList.push({ x: ost.x, y: ost.y, w: ost.w, h: ost.h });
            }
          }
          pillState.forEach((ost, cid) => {
            if (!activeIds.has(cid) && ost.hasPos && ost.alpha > 0.02) {
              unplacedList.push({ x: ost.x, y: ost.y, w: ost.w, h: ost.h });
            }
          });
        }

        for (let di = 0; di < 3; di++) {
          const dist = di === 0 ? d0 : (di === 1 ? d1 : d2);
          for (let ai = 0; ai < PILL_ANG_OFFSETS.length; ai++) {
            const a = baseAng + PILL_ANG_OFFSETS[ai];
            const pcx = sx + Math.cos(a) * dist;
            const pcy = sy + Math.sin(a) * dist;
            const rx = Math.max(minX, Math.min(maxX, pcx - pillW / 2));
            const ry = Math.max(minY, Math.min(maxY, pcy - pillH / 2));
            const nc = clearOfNodes(rx, ry, pillW, pillH);
            const pc = clearOfPills(rx, ry, pillW, pillH, unplacedList);
            const overlapPenalty = (nc < 0 ? nc * 18 : 0) + (pc < 6 ? (pc - 6) * 20 : 0);
            const stayPenalty = useStayBias ? Math.hypot(rx - st.x, ry - st.y) * 0.18 : 0;
            const score = Math.min(nc, 14) + Math.min(pc, 14) * 0.8 - dist * 0.06 + overlapPenalty - stayPenalty;

            if (useStayBias && ai === st.slotDa && di === st.slotDist) {
              prevRx = rx;
              prevRy = ry;
              prevScore = score;
              hasPrevSlot = true;
            }
            if (score > bestScore) {
              bestScore = score;
              bestRx = rx;
              bestRy = ry;
              bestDa = ai;
              bestDist = di;
            }
          }
        }

        if (hasPrevSlot && (bestDa !== st.slotDa || bestDist !== st.slotDist) && bestScore <= prevScore + PILL_HYSTERESIS) {
          bestRx = prevRx;
          bestRy = prevRy;
          bestDa = st.slotDa;
          bestDist = st.slotDist;
        }
        st.slotDa = bestDa;
        st.slotDist = bestDist;

        const depthNorm = Math.max(0, Math.min(1, (1 - depth) * 0.5));
        const targetAlpha = reducedMotion ? 1 : (0.85 + 0.15 * depthNorm);

        let nextX, nextY;
        const wasHidden = !st.hasPos || snapAll || st.alpha <= 0.01;
        if (wasHidden) {
          nextX = bestRx;
          nextY = bestRy;
          st.hasPos = true;
          if (snapAll) {
            st.alpha = targetAlpha;
          } else {
            st.alpha = Math.min(1, Math.max(0, st.alpha + (targetAlpha - st.alpha) * alphaFactor));
          }
        } else {
          let stepX = (bestRx - st.x) * posFactor;
          let stepY = (bestRy - st.y) * posFactor;
          const stepLen = Math.hypot(stepX, stepY);
          if (stepLen > PILL_MAX_STEP) {
            const s = PILL_MAX_STEP / stepLen;
            stepX *= s;
            stepY *= s;
          }
          nextX = st.x + stepX;
          nextY = st.y + stepY;
          st.alpha = Math.min(1, Math.max(0, st.alpha + (targetAlpha - st.alpha) * alphaFactor));
        }

        const resolved = findClearPos(nextX, nextY, st.x, st.y, pillW, pillH, minX, maxX, minY, maxY, !wasHidden, unplacedList);
        st.x = resolved[0];
        st.y = resolved[1];
        st.scale = reducedMotion ? 1 : (0.92 + 0.08 * st.alpha);

        placed.push({ x: st.x, y: st.y, w: pillW, h: pillH });
        drawPill(st.x, st.y, pillW, pillH, st.alpha, st.scale, cl);
      }

      // Fade out hidden clusters instead of popping them out
      const clearHiddenState = (st) => {
        st.alpha = 0;
        st.scale = 0.92;
        st.hasPos = false;
        st.slotDa = -1;
        st.slotDist = -1;
      };
      pillState.forEach((st, cid) => {
        if (activeIds.has(cid)) return;
        if (reducedMotion || snapAll || st.alpha <= 0.01) {
          clearHiddenState(st);
          return;
        }
        st.alpha = Math.max(0, st.alpha + (0 - st.alpha) * alphaFactor);
        if (st.alpha <= 0.01) {
          clearHiddenState(st);
          return;
        }
        st.scale = 0.92 + 0.08 * st.alpha;
        const minX = PILL_MARGIN;
        const maxX = Math.max(minX, width - st.w - PILL_MARGIN);
        const minY = mtr.topPad;
        const maxY = Math.max(minY, height - st.h - PILL_MARGIN);
        const resolved = findClearPos(st.x, st.y, st.x, st.y, st.w, st.h, minX, maxX, minY, maxY, true);
        st.x = resolved[0];
        st.y = resolved[1];
        placed.push({ x: st.x, y: st.y, w: st.w, h: st.h });
        drawPill(st.x, st.y, st.w, st.h, st.alpha, st.scale, st.cl);
      });

      pillSnapPending = false;
      ctx.restore();
      return placed;
    }

    function render(dt) {
      ctx.clearRect(0, 0, width, height);

      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const mtr = getViewportMetrics();

      drawReferenceFloor(mtr, cy, sy, cp, sp);

      // Project all nodes with subtle breathing bobbing when in motion
      const pulsePhase = (animT * 0.34) % 1;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const bob = reducedMotion ? 0 : Math.sin(animT * 1.3 + n.idx * 0.7) * 0.018 * morph;
        const p = project(n.x3, n.y3 + bob, n.z3, n.x2, n.y2, cy, sy, cp, sp, mtr);
        n.sx = p.sx;
        n.sy = p.sy;
        n.ux = p.ux;
        n.uy = p.uy;
        n.depth = p.depth;
        const depthNorm = Math.max(0, Math.min(1, (1 - p.depth) * 0.5));
        const match = !activeFilterSet || activeFilterSet.has(n.id);
        const isPath = activePathIds && activePathIds.includes(n.id);
        n.alpha = match ? (0.42 + depthNorm * 0.58) : 0.14;
        const baseR = match ? (isPath ? 8.2 : 6.4) : 4.2;
        n.sr = baseR * (0.68 + p.pScale * 0.52);
      }

      const focusNode = hovered || pinned;

      // Depth-sorted edges back-to-front
      const sortedEdges = edges.map((e, idx) => ({
        e,
        idx,
        avgDepth: (e.a.depth + e.b.depth) * 0.5
      })).sort((u, v) => v.avgDepth - u.avgDepth);

      ctx.save();
      for (let i = 0; i < sortedEdges.length; i++) {
        const { e, idx, avgDepth } = sortedEdges[i];
        const aMatch = !activeFilterSet || (activeFilterSet.has(e.a.id) && activeFilterSet.has(e.b.id));
        const isFocusEdge = focusNode && (e.a === focusNode || e.b === focusNode);
        if (!aMatch && !isFocusEdge) continue;

        const depthFactor = Math.max(0.25, Math.min(1, (1.15 - avgDepth) * 0.55));
        ctx.beginPath();
        ctx.moveTo(e.a.sx, e.a.sy);
        ctx.lineTo(e.b.sx, e.b.sy);
        if (isFocusEdge) {
          ctx.strokeStyle = pal[focusNode.colorKey];
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 2;
        } else {
          ctx.strokeStyle = pal.line;
          ctx.globalAlpha = (activeFilterSet ? 0.6 : 0.52) * depthFactor;
          ctx.lineWidth = 0.9 + depthFactor * 0.7;
        }
        ctx.stroke();

        // Traveling signal pulses
        if (!reducedMotion && (isFocusEdge || idx % 3 === 0)) {
          const t = (pulsePhase + e.phase) % 1;
          const px = e.a.sx + (e.b.sx - e.a.sx) * t;
          const py = e.a.sy + (e.b.sy - e.a.sy) * t;
          ctx.beginPath();
          ctx.arc(px, py, isFocusEdge ? 3.2 : 2.1 * depthFactor, 0, Math.PI * 2);
          ctx.fillStyle = isFocusEdge ? pal[focusNode.colorKey] : pal.accent;
          ctx.globalAlpha = isFocusEdge ? 0.95 : 0.65 * depthFactor;
          ctx.fill();
        }
      }
      ctx.restore();

      // Active Learning Path arc
      if (activePathIds && activePathIds.length > 1) {
        const pathNodes = activePathIds.map(id => nodes.find(n => n.id === id)).filter(Boolean);
        if (pathNodes.length > 1) {
          ctx.save();
          ctx.strokeStyle = pal.accent;
          ctx.lineWidth = 2.4;
          ctx.setLineDash([6, 4]);
          ctx.globalAlpha = 0.88;
          ctx.beginPath();
          pathNodes.forEach((pn, idx) => {
            if (idx === 0) ctx.moveTo(pn.sx, pn.sy);
            else ctx.lineTo(pn.sx, pn.sy);
          });
          ctx.stroke();
          ctx.restore();
        }
      }

      // Capture the live canvas transform and CSS box mapping used to draw nodes
      const drawT = ctx.getTransform ? ctx.getTransform() : null;
      const canvasRect = canvas.getBoundingClientRect();
      const vpRect = viewport.getBoundingClientRect();
      const bufToCssX = (canvas.width > 0 && canvasRect.width > 0) ? canvasRect.width / canvas.width : 1;
      const bufToCssY = (canvas.height > 0 && canvasRect.height > 0) ? canvasRect.height / canvas.height : 1;
      const offX = canvasRect.left - vpRect.left;
      const offY = canvasRect.top - vpRect.top;
      const tx = drawT ? Math.hypot(drawT.a, drawT.b) : 1;
      const ty = drawT ? Math.hypot(drawT.c, drawT.d) : 1;

      // Painter's sort nodes back-to-front with glowing halos and 3D specular highlights
      const sorted = nodes.slice().sort((a, b) => b.depth - a.depth);
      for (let i = 0; i < sorted.length; i++) {
        const n = sorted[i];
        const isFocus = n === focusNode;
        const isNeighbor = focusNode && edges.some(e => (e.a === focusNode && e.b === n) || (e.b === focusNode && e.a === n));
        const isPath = activePathIds && activePathIds.includes(n.id);
        const col = pal[n.colorKey];
        const r = isFocus ? n.sr * 1.42 : (isNeighbor ? n.sr * 1.18 : n.sr);
        const alpha = isFocus || isNeighbor || isPath ? 1 : n.alpha;

        ctx.save();

        // Soft glowing aura behind foreground/active nodes
        if (alpha > 0.35) {
          const haloR = r * (isFocus ? 2.4 : 1.9);
          const grad = ctx.createRadialGradient(n.sx, n.sy, r * 0.25, n.sx, n.sy, haloR);
          grad.addColorStop(0, col);
          grad.addColorStop(1, 'transparent');
          ctx.globalAlpha = isFocus ? 0.38 : (isPath ? 0.28 : 0.16 * alpha);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(n.sx, n.sy, haloR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Main sphere
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(n.sx, n.sy, r, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();

        // Specular highlight for 3D volume
        if (alpha > 0.3 && r > 4.5) {
          ctx.beginPath();
          ctx.arc(n.sx - r * 0.28, n.sy - r * 0.28, r * 0.28, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = alpha * 0.36;
          ctx.fill();
        }

        if (isFocus || isPath) {
          ctx.globalAlpha = 1;
          ctx.lineWidth = 2;
          ctx.strokeStyle = pal.surface;
          ctx.beginPath();
          ctx.arc(n.sx, n.sy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Readable cluster pills placed outside their cluster, never colliding with dots or each other
      const placedPills = placeClusterPills(mtr, cy, sy, cp, sp, dt) || [];

      // Expose live rendered node positions and fit metrics for automated layout checks (R27)
      const points = [];
      let nMinX = Infinity, nMaxX = -Infinity, nMinY = Infinity, nMaxY = -Infinity;
      let clippedNodes = 0;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (activeFilterSet && !activeFilterSet.has(n.id)) continue;
        const scrX = (drawT ? (drawT.a * n.sx + drawT.c * n.sy + drawT.e) : n.sx) * bufToCssX + offX;
        const scrY = (drawT ? (drawT.b * n.sx + drawT.d * n.sy + drawT.f) : n.sy) * bufToCssY + offY;
        const scrR = n.sr * ((tx * bufToCssX + ty * bufToCssY) * 0.5);
        points.push({
          sx: Number(scrX.toFixed(2)),
          sy: Number(scrY.toFixed(2)),
          sr: Number(scrR.toFixed(2)),
          ux: Number((n.ux || 0).toFixed(5)),
          uy: Number((n.uy || 0).toFixed(5))
        });
        const l = scrX - scrR, r = scrX + scrR, t = scrY - scrR, b = scrY + scrR;
        if (l < nMinX) nMinX = l;
        if (r > nMaxX) nMaxX = r;
        if (t < nMinY) nMinY = t;
        if (b > nMaxY) nMaxY = b;
        if (l < -1 || r > width + 1 || t < -1 || b > height + 1) clippedNodes++;
      }
      let pMinX = nMinX, pMaxX = nMaxX, pMinY = nMinY, pMaxY = nMaxY;
      let clippedPills = 0;
      for (let i = 0; i < placedPills.length; i++) {
        const p = placedPills[i];
        if (p.x < pMinX) pMinX = p.x;
        if (p.x + p.w > pMaxX) pMaxX = p.x + p.w;
        if (p.y < pMinY) pMinY = p.y;
        if (p.y + p.h > pMaxY) pMaxY = p.y + p.h;
        if (p.x < -1 || p.x + p.w > width + 1 || p.y < -1 || p.y + p.h > height + 1) clippedPills++;
      }
      if (isFinite(nMinX) && width > 0 && height > 0) {
        const usableH = Math.max(1, mtr.usableH);
        const fillW = Math.max(0, (nMaxX - nMinX) / width);
        const fillH = Math.max(0, (nMaxY - nMinY) / usableH);
        const combinedFillW = Math.max(0, (pMaxX - pMinX) / width);
        const combinedFillH = Math.max(0, (pMaxY - pMinY) / height);
        const fitRatio3 = Math.max(mtr.fitX, mtr.fitY) / Math.max(1e-6, Math.min(mtr.fitX, mtr.fitY));
        const scaleRatio2 = Math.max(mtr.scale2X, mtr.scale2Y) / Math.max(1e-6, Math.min(mtr.scale2X, mtr.scale2Y));
        const aspectRatio = mode === '2d' ? scaleRatio2 : fitRatio3;
        const metrics = {
          mode,
          width,
          height,
          usableH: Math.round(usableH),
          hudTopPad,
          fitX: Number(mtr.fitX.toFixed(2)),
          fitY: Number(mtr.fitY.toFixed(2)),
          scale2X: Number(mtr.scale2X.toFixed(2)),
          scale2Y: Number(mtr.scale2Y.toFixed(2)),
          fitRatio3: Number(fitRatio3.toFixed(3)),
          scaleRatio2: Number(scaleRatio2.toFixed(3)),
          aspectRatio: Number(aspectRatio.toFixed(3)),
          fillW: Number(fillW.toFixed(3)),
          fillH: Number(fillH.toFixed(3)),
          combinedFillW: Number(combinedFillW.toFixed(3)),
          combinedFillH: Number(combinedFillH.toFixed(3)),
          clippedNodes,
          clippedPills,
          nodeBounds: { minX: Math.round(nMinX), maxX: Math.round(nMaxX), minY: Math.round(nMinY), maxY: Math.round(nMaxY) },
          pillBounds: { minX: Math.round(pMinX), maxX: Math.round(pMaxX), minY: Math.round(pMinY), maxY: Math.round(pMaxY) },
          points
        };
        window.__kmapMetrics = metrics;
        viewport.dataset.kmapMode = mode;
        viewport.dataset.kmapFillW = String(metrics.fillW);
        viewport.dataset.kmapFillH = String(metrics.fillH);
        viewport.dataset.kmapClipped = String(clippedNodes + clippedPills);
        viewport.dataset.kmapFitRatio3 = String(metrics.fitRatio3);
        viewport.dataset.kmapScaleRatio2 = String(metrics.scaleRatio2);
        viewport.dataset.kmapAspectRatio = String(metrics.aspectRatio);
      }
    }

    function hitTest(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      let best = null;
      let bestDist = 22;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (activeFilterSet && !activeFilterSet.has(n.id)) continue;
        const d = Math.hypot(n.sx - x, n.sy - y);
        if (d < bestDist) {
          bestDist = d;
          best = n;
        }
      }
      return best;
    }

    function openNode(n) {
      if (!n) return;
      if (n.item.external) {
        window.open(n.item.path, '_blank', 'noopener');
      } else {
        window.location.href = n.item.path;
      }
    }

    canvas.addEventListener('pointerdown', (e) => {
      dragging = {
        id: e.pointerId,
        type: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false
      };
      if (e.pointerType !== 'touch') {
        canvas.setPointerCapture(e.pointerId);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (dragging && dragging.id === e.pointerId) {
        const dx = e.clientX - dragging.lastX;
        const dy = e.clientY - dragging.lastY;
        if (Math.hypot(e.clientX - dragging.startX, e.clientY - dragging.startY) > 5) {
          dragging.moved = true;
        }
        if (mode === '3d') {
          yaw += dx * 0.0085;
          velYaw = dx * 0.003;
          if (dragging.type !== 'touch') {
            pitch += dy * 0.0075;
            velPitch = dy * 0.0025;
          }
          drawOnce();
        }
        dragging.lastX = e.clientX;
        dragging.lastY = e.clientY;
        return;
      }

      if (e.pointerType !== 'touch') {
        const hit = hitTest(e.clientX, e.clientY);
        if (hit !== hovered) {
          hovered = hit;
          canvas.classList.toggle('is-hovering', !!hit);
          if (!pinned) showTip(hit, false);
          drawOnce();
        } else if (hit && !pinned) {
          showTip(hit, false);
        }
      }
    });

    canvas.addEventListener('pointerup', (e) => {
      if (!dragging || dragging.id !== e.pointerId) return;
      const wasMoved = dragging.moved;
      const pType = dragging.type;
      dragging = null;
      if (!wasMoved) {
        const hit = hitTest(e.clientX, e.clientY);
        if (pType === 'touch') {
          if (hit) {
            if (pinned === hit) openNode(hit);
            else {
              pinned = hit;
              hovered = null;
              showTip(hit, true);
              drawOnce();
            }
          } else if (pinned) {
            pinned = null;
            showTip(null, false);
            drawOnce();
          }
        } else if (hit) {
          openNode(hit);
        } else if (pinned) {
          pinned = null;
          showTip(null, false);
          drawOnce();
        }
      }
    });

    canvas.addEventListener('pointercancel', () => { dragging = null; });
    canvas.addEventListener('pointerleave', () => {
      if (!dragging && hovered) {
        hovered = null;
        canvas.classList.remove('is-hovering');
        if (!pinned) showTip(null, false);
        drawOnce();
      }
    });

    canvas.addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        if (e.key === 'ArrowLeft') yaw -= 0.14;
        if (e.key === 'ArrowRight') yaw += 0.14;
        if (e.key === 'ArrowUp') pitch -= 0.1;
        if (e.key === 'ArrowDown') pitch += 0.1;
        drawOnce();
      } else if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        const pool = activeFilterSet ? nodes.filter(n => activeFilterSet.has(n.id)) : nodes;
        if (!pool.length) return;
        kbIdx = (kbIdx + (e.key === ']' ? 1 : -1) + pool.length) % pool.length;
        pinned = pool[kbIdx];
        showTip(pinned, true);
        drawOnce();
      } else if ((e.key === 'Enter' || e.key === ' ') && pinned) {
        e.preventDefault();
        openNode(pinned);
      } else if (e.key === 'Escape' && pinned) {
        pinned = null;
        showTip(null, false);
        drawOnce();
      } else if (e.key === '+' || e.key === '=') {
        zoom = Math.min(1.45, zoom + 0.1);
        drawOnce();
      } else if (e.key === '-') {
        zoom = Math.max(0.75, zoom - 0.1);
        drawOnce();
      }
    });

    function setMode(next) {
      mode = next;
      targetMorph = next === '3d' ? 1 : 0;
      if (reducedMotion) morph = targetMorph;
      btn3d.setAttribute('aria-pressed', String(next === '3d'));
      btn2d.setAttribute('aria-pressed', String(next === '2d'));
      drawOnce();
    }

    btn3d.addEventListener('click', () => setMode('3d'));
    btn2d.addEventListener('click', () => setMode('2d'));
    btnReset.addEventListener('click', () => {
      yaw = 0.5;
      pitch = 0.28;
      zoom = 1;
      velYaw = 0;
      velPitch = 0;
      pinned = null;
      hovered = null;
      pillSnapPending = true;
      showTip(null, false);
      setMode('3d');
    });

    if (btnClearFilters) {
      btnClearFilters.addEventListener('click', () => {
        if (callbacks && callbacks.onClearFilters) {
          callbacks.onClearFilters();
        }
      });
    }

    const ro = new ResizeObserver(resize);
    ro.observe(viewport);
    if (hudEl) ro.observe(hudEl);
    const mainWrapEl = viewport.closest('.home-main-wrap');
    if (mainWrapEl) ro.observe(mainWrapEl);

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('orientationchange', () => {
      resize();
      setTimeout(resize, 80);
    }, { passive: true });
    window.addEventListener('learn:rail', () => {
      resize();
      requestAnimationFrame(resize);
    });

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        inView = entries[0] ? entries[0].isIntersecting : true;
        if (inView) ensureLoop();
      }, { threshold: 0.05 });
      io.observe(viewport);
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) ensureLoop();
    });

    window.addEventListener('learn:theme', () => {
      pal = readPalette();
      drawOnce();
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        pillSnapPending = true;
        measureHudTopPad();
        const b = getUsableBounds();
        layout2D(b.usableW / b.usableH);
        drawOnce();
      });
    }

    if (mqReduce && mqReduce.addEventListener) {
      mqReduce.addEventListener('change', (ev) => {
        reducedMotion = ev.matches;
        drawOnce();
      });
    }

    resize();
    ensureLoop();

    return {
      setFilter(matchingIds, pathIds, activeTopicId, hasActiveFilters) {
        activeFilterSet = matchingIds;
        activePathIds = pathIds || null;
        hovered = null;
        pinned = null;
        canvas.classList.remove('is-hovering');
        showTip(null, false);
        kbIdx = -1;
        updateMetaLabel(activeFilterSet);
        if (btnClearFilters) {
          btnClearFilters.hidden = !hasActiveFilters;
        }
        measureHudTopPad();
        drawOnce();
      },
      resize() {
        resize();
      }
    };
  }

  /* ==================== CARD & ROW RENDERING ==================== */

  const FORMAT_LABELS = {
    explainers: 'Explainer',
    notebooks: 'Notebook',
    '3d': '3D',
    systemDesign: 'System Design',
    tools: 'Tool',
    blog: 'Blog',
    concepts: 'Concepts',
    papers: 'Paper',
    interview: 'Course',
    sites: 'External site'
  };

  function cardEl(item, sectionId, extraMeta) {
    const a = document.createElement('a');
    a.className = 'card' + (extraMeta && extraMeta.featured ? ' card--featured' : '');
    a.href = item.path;
    if (item.external) {
      a.target = '_blank';
      a.rel = 'noopener';
      a.dataset.external = 'true';
    }
    a.dataset.path = item.path;
    a.dataset.topics = (item.topics || []).join(',');
    a.dataset.subtopics = (item.subtopics || []).join(',');
    a.dataset.tags = (item.tags || []).map(t => t.toLowerCase()).join(',');
    a.dataset.haystack = [
      item.title,
      item.author || '',
      item.desc,
      (item.tags || []).join(' '),
      (item.keywords || []).join(' '),
      (item.topics || []).join(' '),
      (item.subtopics || []).join(' ')
    ].join(' ');

    const art = document.createElement('div');
    art.className = 'card-art';
    art.innerHTML = buildIllustration(item, sectionId, false);

    const kindLabel = FORMAT_LABELS[sectionId] || item.kind || '';
    if (kindLabel) {
      const k = document.createElement('span');
      k.className = 'card-kind';
      k.textContent = kindLabel;
      art.appendChild(k);
    }

    const body = document.createElement('div');
    body.className = 'card-body';

    const title = document.createElement('h3');
    title.className = 'card-title';
    title.textContent = item.title;

    const desc = document.createElement('p');
    desc.className = 'card-desc';
    desc.textContent = item.desc;

    body.appendChild(title);
    if (item.author) {
      const by = document.createElement('div');
      by.className = 'card-by';
      by.textContent = 'By ' + item.author;
      body.appendChild(by);
    }
    body.appendChild(desc);

    const tags = (item.tags || []).slice(0, 3);
    if (tags.length) {
      const tagRow = document.createElement('div');
      tagRow.className = 'card-tags';
      tags.forEach(tg => {
        const s = document.createElement('span');
        s.className = 'card-tag';
        s.textContent = tg;
        tagRow.appendChild(s);
      });
      body.appendChild(tagRow);
    }

    a.appendChild(art);
    a.appendChild(body);
    return a;
  }

  function blogRowEl(post) {
    const a = document.createElement('a');
    a.className = 'blog-row';
    a.href = post.path;
    a.dataset.path = post.path;
    a.dataset.topics = (post.topics || []).join(',');
    a.dataset.subtopics = (post.subtopics || []).join(',');
    a.dataset.tags = (post.tags || []).map(t => t.toLowerCase()).join(',');
    a.dataset.haystack = [
      post.title,
      post.desc,
      post.date,
      (post.tags || []).join(' '),
      (post.keywords || []).join(' '),
      (post.topics || []).join(' '),
      (post.subtopics || []).join(' ')
    ].join(' ');

    const thumb = document.createElement('div');
    thumb.className = 'blog-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    thumb.innerHTML = buildIllustration(post, 'blog', true);

    const main = document.createElement('div');
    main.className = 'blog-main';

    const meta = document.createElement('div');
    meta.className = 'blog-meta';
    const fmt = document.createElement('span');
    fmt.className = 'blog-format';
    fmt.textContent = 'Blog';
    meta.appendChild(fmt);
    if (post.date) {
      const dt = document.createElement('span');
      dt.textContent = post.date;
      meta.appendChild(dt);
    }
    if (post.tags && post.tags.length) {
      const tg = document.createElement('span');
      tg.textContent = '· ' + post.tags.slice(0, 2).join(' · ');
      meta.appendChild(tg);
    }

    const t = document.createElement('span');
    t.className = 'blog-title';
    t.textContent = post.title;

    const d = document.createElement('span');
    d.className = 'blog-desc';
    d.textContent = post.desc;

    main.appendChild(meta);
    main.appendChild(t);
    main.appendChild(d);

    a.appendChild(thumb);
    a.appendChild(main);
    return a;
  }

  /* ==================== MAIN PORTAL INITIALIZATION ==================== */

  let searchIndex = null;
  let indexLoading = null;
  const ensureIndex = () => {
    if (searchIndex) return Promise.resolve(searchIndex);
    if (indexLoading) return indexLoading;
    indexLoading = fetch('search-index.json')
      .then(r => (r.ok ? r.json() : []))
      .then(data => {
        searchIndex = Array.isArray(data) ? data : [];
        return searchIndex;
      })
      .catch(() => { searchIndex = []; return searchIndex; });
    return indexLoading;
  };

  const pageTitleMap = {};
  const searchWrap = document.getElementById('search-wrap');
  const input = document.getElementById('search-input');
  const clearBtn = document.getElementById('search-clear');
  const emptyState = document.getElementById('empty-state');
  const emptyText = document.getElementById('empty-text');
  const emptyReset = document.getElementById('empty-reset');
  const deepPanel = document.getElementById('deep-panel');
  const deepList = document.getElementById('deep-list');
  const countDeep = document.getElementById('count-deep');

  const RECOMMENDED_PATH_BY_TOPIC = {
    foundations: 'transformers',
    training: 'transformers',
    inference: 'inference',
    'gpus-systems': 'gpu',
    numbers: 'gpu',
    'retrieval-ranking': 'rag',
    agents: 'agents',
    'prod-ml': 'prod-ml',
    classical: 'classical',
    'benchmarks-guides': 'inference'
  };

  const state = {
    query: '',
    topic: null,
    subtopic: null,
    learningPath: null
  };

  let kmapController = null;
  let catalogData = null;
  let allItems = [];
  let itemByPath = {};
  let topicById = {};

  function itemMatchesState(item, parsedQuery, opts) {
    if (!item) return false;
    const o = opts || {};
    if (!o.ignoreTopic && state.topic) {
      const tList = Array.isArray(item.topics) ? item.topics : [];
      if (!tList.includes(state.topic)) return false;
    }
    if (!o.ignoreSubtopic && state.subtopic) {
      const sList = Array.isArray(item.subtopics) ? item.subtopics : [];
      if (!sList.includes(state.subtopic)) return false;
    }
    if (!o.ignoreQuery && parsedQuery && parsedQuery.q && !matchText(item._haystack, parsedQuery)) {
      return false;
    }
    return true;
  }

  function getActivePathIds() {
    if (!state.learningPath) return null;
    const tr = LEARNING_PATHS.find(p => p.id === state.learningPath);
    if (!tr) return null;
    return tr.steps.map(s => s.path).filter(p => itemByPath[p]);
  }

  function renderLearningPaths() {
    const bandEl = document.getElementById('learning-paths');
    const toggleBtn = document.getElementById('paths-toggle-btn');
    const startPathsBtn = document.getElementById('start-paths-btn');
    const closeBtn = document.getElementById('paths-close-btn');
    const drawerEl = document.getElementById('paths-drawer');
    const choicesEl = document.getElementById('paths-choices');
    const flowEl = document.getElementById('path-flow');
    if (!bandEl || !flowEl) return;

    const recId = state.topic ? RECOMMENDED_PATH_BY_TOPIC[state.topic] : null;
    const recTrack = recId ? LEARNING_PATHS.find(p => p.id === recId) : null;
    const isOpen = Boolean(state.learningPath);

    bandEl.hidden = !isOpen;
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', String(isOpen));
    }
    if (startPathsBtn) {
      startPathsBtn.setAttribute('aria-expanded', String(isOpen));
    }
    if (closeBtn) {
      closeBtn.hidden = !isOpen;
    }
    if (drawerEl) {
      drawerEl.hidden = !isOpen;
    }

    if (!isOpen) {
      flowEl.innerHTML = '';
      if (choicesEl) choicesEl.innerHTML = '';
      return;
    }

    const current = LEARNING_PATHS.find(p => p.id === state.learningPath) || recTrack || LEARNING_PATHS[0];
    state.learningPath = current.id;

    if (choicesEl) {
      choicesEl.innerHTML = '';
      LEARNING_PATHS.forEach(track => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'paths-choice';
        btn.dataset.pathId = track.id;
        btn.setAttribute('aria-pressed', String(track.id === current.id));
        btn.textContent = track.label;
        btn.addEventListener('click', () => {
          state.learningPath = track.id;
          renderLearningPaths();
          syncMapFilter();
        });
        choicesEl.appendChild(btn);
      });
    }

    const visibleSteps = current.steps.filter(s => itemByPath[s.path]);
    flowEl.innerHTML = '';
    visibleSteps.forEach((step, idx) => {
      const item = itemByPath[step.path];
      const a = document.createElement('a');
      a.className = 'path-step';
      a.href = item.path;
      if (item.external) {
        a.target = '_blank';
        a.rel = 'noopener';
      }
      a.innerHTML = `
        <div class="path-step-top">
          <span class="path-step-num">${esc(step.tag)}</span>
          <span class="path-step-arrow" aria-hidden="true">${idx < visibleSteps.length - 1 ? '→' : '↗'}</span>
        </div>
        <div class="path-step-title">${esc(item.title)}</div>
        <div class="path-step-sub">${esc(item.desc)}</div>
      `;
      flowEl.appendChild(a);
    });
  }

  /* ==================== COLLAPSIBLE SIDEBAR, DRAWER & SHEET ==================== */

  const TOPICS_KEY = 'learn:topics';
  const sidebarEl = document.getElementById('home-sidebar');
  const scrimEl = document.getElementById('sidebar-scrim');
  const topicsGroupEl = document.getElementById('sb-topics-group');
  const topicsToggleEl = document.getElementById('sb-topics-toggle');
  const topicsCollapseEl = document.getElementById('sb-topics-collapse');
  const drawerCloseBtn = document.getElementById('sb-drawer-close');
  const drawerClearBtn = document.getElementById('sb-drawer-clear');
  const allBtnEl = document.getElementById('sb-all-btn');
  const mqDesktop = window.matchMedia('(min-width: 1200px)');

  function readPref(key, collapsedVal) {
    try {
      return localStorage.getItem(key) === collapsedVal ? collapsedVal : 'open';
    } catch (e) {
      return 'open';
    }
  }

  function writePref(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (e) {}
  }

  let topicsPref = readPref(TOPICS_KEY, 'collapsed');
  let mobileOpen = false;
  let suppressSpyUntil = 0;

  function syncGroupState(groupEl, toggleEl, collapseEl, pref) {
    const isOpen = pref === 'open';
    if (groupEl) groupEl.classList.toggle('is-collapsed', !isOpen);
    if (toggleEl) toggleEl.setAttribute('aria-expanded', String(isOpen));
    if (collapseEl) collapseEl.inert = !isOpen;
  }

  if (topicsToggleEl) {
    topicsToggleEl.addEventListener('click', () => {
      topicsPref = topicsPref === 'open' ? 'collapsed' : 'open';
      writePref(TOPICS_KEY, topicsPref);
      syncGroupState(topicsGroupEl, topicsToggleEl, topicsCollapseEl, topicsPref);
    });
  }
  syncGroupState(topicsGroupEl, topicsToggleEl, topicsCollapseEl, topicsPref);

  function syncSidebarState(opts) {
    const moveFocus = opts && opts.moveFocus;
    const resizeMap = opts && opts.resizeMap;
    const menuBtn = document.getElementById('site-menu-btn');

    if (mqDesktop.matches) {
      mobileOpen = false;
      document.body.classList.remove('sidebar-mobile-open');
      document.documentElement.classList.remove('sidebar-scroll-lock');
      if (sidebarEl) {
        sidebarEl.inert = false;
        sidebarEl.setAttribute('aria-hidden', 'false');
      }
      if (menuBtn) {
        menuBtn.setAttribute('aria-expanded', 'false');
      }
    } else {
      document.body.classList.toggle('sidebar-mobile-open', mobileOpen);
      document.documentElement.classList.toggle('sidebar-scroll-lock', mobileOpen);
      if (sidebarEl) {
        sidebarEl.inert = !mobileOpen;
        sidebarEl.setAttribute('aria-hidden', String(!mobileOpen));
      }
      if (menuBtn) {
        menuBtn.setAttribute('aria-expanded', String(mobileOpen));
      }
      if (moveFocus) {
        if (mobileOpen && sidebarEl) {
          requestAnimationFrame(() => {
            const first = sidebarEl.querySelector('button:not([disabled]):not([hidden]), a[href]');
            if (first) first.focus({ preventScroll: true });
            else sidebarEl.focus({ preventScroll: true });
          });
        } else if (!mobileOpen && menuBtn) {
          menuBtn.focus({ preventScroll: true });
        }
      }
    }

    if (resizeMap && kmapController) {
      kmapController.resize();
      requestAnimationFrame(() => {
        if (kmapController) kmapController.resize();
      });
    }
  }

  function closeMobileDrawer(moveFocus) {
    if (mqDesktop.matches || !mobileOpen) return;
    mobileOpen = false;
    syncSidebarState({ moveFocus: moveFocus !== false });
  }

  function toggleDrawer() {
    if (mqDesktop.matches) return;
    mobileOpen = !mobileOpen;
    syncSidebarState({ moveFocus: true });
  }

  function bindMenuButton() {
    const menuBtn = document.getElementById('site-menu-btn');
    if (menuBtn && !menuBtn.dataset.bound) {
      menuBtn.dataset.bound = '1';
      menuBtn.addEventListener('click', toggleDrawer);
    }
    syncSidebarState();
    updateFilterBadge();
  }

  if (document.getElementById('site-menu-btn')) {
    bindMenuButton();
  } else {
    document.addEventListener('DOMContentLoaded', bindMenuButton);
  }
  syncSidebarState();

  if (scrimEl) {
    scrimEl.addEventListener('click', () => closeMobileDrawer(true));
  }
  if (drawerCloseBtn) {
    drawerCloseBtn.addEventListener('click', () => closeMobileDrawer(true));
  }
  if (drawerClearBtn) {
    drawerClearBtn.addEventListener('click', () => {
      clearFilters({ keepDrawerOpen: true });
    });
  }

  if (sidebarEl) {
    sidebarEl.querySelectorAll('.sidebar-more a').forEach(a => {
      a.addEventListener('click', () => closeMobileDrawer(false));
    });
  }

  if (mqDesktop.addEventListener) {
    mqDesktop.addEventListener('change', () => {
      mobileOpen = false;
      syncSidebarState({ resizeMap: true });
    });
  }

  function activeFilterCount() {
    let n = 0;
    if (state.topic) n++;
    if (state.subtopic) n++;
    if (state.query.trim()) n++;
    return n;
  }

  function updateFilterBadge() {
    const n = activeFilterCount();
    const menuBtn = document.getElementById('site-menu-btn');
    const menuLabel = document.getElementById('site-menu-label');
    if (menuLabel) {
      menuLabel.textContent = n > 0 ? 'Filters (' + n + ')' : 'Filters';
    }
    if (menuBtn) {
      menuBtn.dataset.hasFilters = String(n > 0);
      menuBtn.setAttribute('aria-label', n > 0 ? 'Filters (' + n + ' active)' : 'Filters');
    }
    if (drawerClearBtn) {
      drawerClearBtn.hidden = n === 0;
    }
  }

  function setBrowseScrollSpyActive(targetId) {
    document.querySelectorAll('.site-bar--home a.site-link[data-section]').forEach(link => {
      const secId = link.getAttribute('data-section');
      const active = secId === targetId && !link.classList.contains('is-empty');
      link.classList.toggle('is-active', active);
    });
  }

  function updateTopBarFormats(secCounts) {
    document.querySelectorAll('.site-bar--home a.site-link[data-section]').forEach(link => {
      const secId = link.getAttribute('data-section');
      const cnt = Object.prototype.hasOwnProperty.call(secCounts, secId) ? secCounts[secId] : 0;
      const cntEl = link.querySelector('.site-link-cnt');
      if (cntEl) cntEl.textContent = cnt;
      const isEmpty = cnt === 0;
      link.classList.toggle('is-empty', isEmpty);
      if (isEmpty) {
        link.setAttribute('aria-disabled', 'true');
        link.classList.remove('is-active');
      } else {
        link.removeAttribute('aria-disabled');
      }
    });
  }

  function bindTopBarFormats() {
    document.querySelectorAll('.site-bar--home a.site-link[data-section]').forEach(link => {
      if (link.dataset.bound) return;
      link.dataset.bound = '1';
      link.addEventListener('click', (e) => {
        if (link.classList.contains('is-empty') || link.getAttribute('aria-disabled') === 'true') {
          e.preventDefault();
          return;
        }
        const secId = link.getAttribute('data-section');
        const target = secId ? document.getElementById(secId) : null;
        if (!target || target.hidden) {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        const url = new URL(location.href);
        url.hash = '#' + secId;
        history.replaceState(null, '', url.pathname + url.search + url.hash);
        suppressSpyUntil = Date.now() + 60;
        setBrowseScrollSpyActive(secId);
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    });
  }

  function computeActiveSection() {
    const visibleSecs = Array.from(document.querySelectorAll('.portal-section')).filter(s => !s.hidden);
    if (!visibleSecs.length) return 'all';
    if (window.scrollY < 80) return 'all';
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll > 0 && window.scrollY >= maxScroll - 4) {
      return visibleSecs[visibleSecs.length - 1].id;
    }
    const threshold = Math.max(124, window.innerHeight * 0.32);
    let active = 'all';
    for (let i = 0; i < visibleSecs.length; i++) {
      const rect = visibleSecs[i].getBoundingClientRect();
      if (rect.top <= threshold) {
        active = visibleSecs[i].id;
      } else {
        break;
      }
    }
    return active;
  }

  function toggleTopic(topicId) {
    if (state.topic === topicId) {
      state.topic = null;
      state.subtopic = null;
    } else {
      state.topic = topicId;
      state.subtopic = null;
      if (topicsPref === 'collapsed') {
        topicsPref = 'open';
        writePref(TOPICS_KEY, topicsPref);
        syncGroupState(topicsGroupEl, topicsToggleEl, topicsCollapseEl, topicsPref);
      }
    }
    if (state.learningPath && state.topic && RECOMMENDED_PATH_BY_TOPIC[state.topic]) {
      state.learningPath = RECOMMENDED_PATH_BY_TOPIC[state.topic];
    }
    applyState();
  }

  function toggleSubtopic(subId) {
    state.subtopic = state.subtopic === subId ? null : subId;
    applyState();
  }

  function renderSubtopicBar(topicObj, subCounts, topicTotal, visibleCount) {
    const barEl = document.getElementById('subtopic-bar');
    const lblEl = document.getElementById('subtopic-bar-label');
    const cntEl = document.getElementById('subtopic-bar-count');
    const pillsEl = document.getElementById('subtopic-pills');
    if (!barEl || !pillsEl) return;

    if (!topicObj) {
      barEl.hidden = true;
      pillsEl.innerHTML = '';
      return;
    }

    barEl.hidden = false;
    if (lblEl) lblEl.textContent = topicObj.title;
    if (cntEl) cntEl.textContent = visibleCount + (visibleCount === 1 ? ' resource' : ' resources');

    pillsEl.innerHTML = '';
    const allPill = document.createElement('button');
    allPill.type = 'button';
    allPill.className = 'subtopic-pill';
    allPill.dataset.subtopicId = '__all__';
    allPill.setAttribute('aria-pressed', String(!state.subtopic));
    allPill.innerHTML = `<span>All in ${esc(topicObj.shortTitle || topicObj.title)}</span><span class="subtopic-pill-cnt">${topicTotal}</span>`;
    allPill.addEventListener('click', () => {
      if (state.subtopic) {
        state.subtopic = null;
        applyState();
      }
    });
    pillsEl.appendChild(allPill);

    (topicObj.subtopics || []).forEach(sub => {
      const cnt = Object.prototype.hasOwnProperty.call(subCounts, sub.id) ? subCounts[sub.id] : 0;
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'subtopic-pill' + (cnt === 0 ? ' is-empty' : '');
      pill.dataset.subtopicId = sub.id;
      const isCur = state.subtopic === sub.id;
      pill.setAttribute('aria-pressed', String(isCur));
      pill.innerHTML = `<span>${esc(sub.label)}</span><span class="subtopic-pill-cnt">${cnt}</span>`;
      pill.addEventListener('click', () => toggleSubtopic(sub.id));
      pillsEl.appendChild(pill);
    });
  }

  function renderSidebarControls(topicCounts, subtopicCounts, allQueryCount) {
    const allCountEl = document.getElementById('sb-all-count');
    if (allCountEl) {
      allCountEl.textContent = allQueryCount;
    }
    if (allBtnEl) {
      const noTopic = !state.topic && !state.subtopic;
      allBtnEl.setAttribute('aria-pressed', String(noTopic));
      allBtnEl.classList.toggle('is-active', noTopic);
    }

    const topicsList = document.getElementById('sb-topics-list');
    if (topicsList) {
      topicsList.querySelectorAll('.topic-item').forEach(itemEl => {
        const oldSub = itemEl.querySelector('.topic-sublist');
        if (oldSub) oldSub.remove();

        const catId = itemEl.dataset.topicId;
        const btn = itemEl.querySelector('.topic-chip');
        const cntEl = itemEl.querySelector('.sec-pill-cnt');
        const cnt = Object.prototype.hasOwnProperty.call(topicCounts, catId) ? topicCounts[catId] : 0;
        if (cntEl) cntEl.textContent = cnt;

        const isPressed = state.topic === catId;
        const subListId = 'sb-sublist-' + catId;
        if (btn) {
          btn.setAttribute('aria-pressed', String(isPressed));
          btn.setAttribute('aria-expanded', String(isPressed));
          btn.setAttribute('aria-controls', subListId);
          btn.classList.toggle('is-empty', cnt === 0 && !isPressed);
        }

        if (isPressed) {
          const cat = topicById[catId];
          const subs = cat && Array.isArray(cat.subtopics) ? cat.subtopics : [];
          if (subs.length) {
            const subList = document.createElement('div');
            subList.id = subListId;
            subList.className = 'topic-sublist';
            subList.setAttribute('role', 'group');
            subList.setAttribute('aria-label', cat.title + ' subtopics');

            subs.forEach(sub => {
              const subCnt = Object.prototype.hasOwnProperty.call(subtopicCounts, sub.id) ? subtopicCounts[sub.id] : 0;
              const subBtn = document.createElement('button');
              subBtn.type = 'button';
              subBtn.className = 'topic-subbtn' + (subCnt === 0 ? ' is-empty' : '');
              subBtn.dataset.subtopicId = sub.id;
              subBtn.title = sub.label;
              const isCur = state.subtopic === sub.id;
              subBtn.setAttribute('aria-pressed', String(isCur));
              if (isCur) subBtn.setAttribute('aria-current', 'true');
              subBtn.innerHTML = `<span class="sidebar-label">${esc(sub.label)}</span><span class="sec-pill-cnt">${subCnt}</span>`;
              subBtn.addEventListener('click', () => {
                toggleSubtopic(sub.id);
                closeMobileDrawer(true);
              });
              subList.appendChild(subBtn);
            });

            itemEl.appendChild(subList);
          }
        }
      });
    }

    if (Date.now() >= suppressSpyUntil) {
      setBrowseScrollSpyActive(computeActiveSection());
    }
  }

  let spyBound = false;

  function buildSidebarSkeleton(cat) {
    const topicsList = document.getElementById('sb-topics-list');

    if (allBtnEl && !allBtnEl.dataset.bound) {
      allBtnEl.dataset.bound = '1';
      allBtnEl.addEventListener('click', () => {
        state.topic = null;
        state.subtopic = null;
        applyState();
        closeMobileDrawer(true);
        window.scrollTo({ top: 0, behavior: 'auto' });
      });
    }

    if (topicsList) {
      topicsList.innerHTML = '';
      (cat.topics || []).forEach(c => {
        const itemEl = document.createElement('div');
        itemEl.className = 'topic-item';
        itemEl.dataset.topicId = c.id;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'topic-chip';
        btn.dataset.topic = c.id;
        btn.title = c.title;
        btn.setAttribute('aria-pressed', 'false');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-controls', 'sb-sublist-' + c.id);
        const dotVar = (!c.colorKey || c.colorKey === 'accent') ? 'site-accent' : 'hm-' + c.colorKey;
        btn.innerHTML = `<span class="topic-dot" style="background:var(--${dotVar})" aria-hidden="true"></span><span class="sidebar-label">${esc(c.title)}</span><span class="sec-pill-cnt">0</span>`;
        btn.addEventListener('click', () => {
          toggleTopic(c.id);
        });
        itemEl.appendChild(btn);
        topicsList.appendChild(itemEl);
      });
    }

    bindTopBarFormats();

    const sbSitesLink = document.getElementById('sb-sites-link');
    if (sbSitesLink && !sbSitesLink.dataset.bound) {
      sbSitesLink.dataset.bound = '1';
      sbSitesLink.addEventListener('click', (e) => {
        if (sbSitesLink.classList.contains('is-empty') || sbSitesLink.getAttribute('aria-disabled') === 'true') {
          e.preventDefault();
          return;
        }
        const target = document.getElementById('sites');
        if (!target || target.hidden) {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        closeMobileDrawer(false);
        const url = new URL(location.href);
        url.hash = '#sites';
        history.replaceState(null, '', url.pathname + url.search + url.hash);
        suppressSpyUntil = Date.now() + 60;
        setBrowseScrollSpyActive('sites');
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    }

    const pathsToggleBtn = document.getElementById('paths-toggle-btn');
    const pathsCloseBtn = document.getElementById('paths-close-btn');
    const startPathsBtn = document.getElementById('start-paths-btn');
    if (startPathsBtn && !startPathsBtn.dataset.bound) {
      startPathsBtn.dataset.bound = '1';
      startPathsBtn.setAttribute('aria-controls', 'paths-drawer');
      startPathsBtn.setAttribute('aria-expanded', String(Boolean(state.learningPath)));
      startPathsBtn.addEventListener('click', () => {
        if (!state.learningPath) {
          const recId = state.topic ? RECOMMENDED_PATH_BY_TOPIC[state.topic] : null;
          state.learningPath = recId || LEARNING_PATHS[0].id;
          renderLearningPaths();
          syncMapFilter();
        }
        const bandEl = document.getElementById('learning-paths');
        if (bandEl) {
          const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          bandEl.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
        }
        requestAnimationFrame(() => {
          const drawer = document.getElementById('paths-drawer');
          const focusTarget = (drawer && drawer.querySelector('.paths-choice[aria-pressed="true"], .paths-choice, #paths-close-btn')) || drawer;
          if (focusTarget) {
            if (focusTarget === drawer && !focusTarget.hasAttribute('tabindex')) {
              focusTarget.setAttribute('tabindex', '-1');
            }
            if (typeof focusTarget.focus === 'function') {
              focusTarget.focus({ preventScroll: true });
            }
          }
        });
      });
    }
    if (pathsToggleBtn && !pathsToggleBtn.dataset.bound) {
      pathsToggleBtn.dataset.bound = '1';
      pathsToggleBtn.addEventListener('click', () => {
        if (state.learningPath) {
          state.learningPath = null;
        } else {
          const recId = state.topic ? RECOMMENDED_PATH_BY_TOPIC[state.topic] : null;
          state.learningPath = recId || LEARNING_PATHS[0].id;
        }
        renderLearningPaths();
        syncMapFilter();
      });
    }
    if (pathsCloseBtn && !pathsCloseBtn.dataset.bound) {
      pathsCloseBtn.dataset.bound = '1';
      pathsCloseBtn.addEventListener('click', () => {
        state.learningPath = null;
        renderLearningPaths();
        syncMapFilter();
        if (startPathsBtn && typeof startPathsBtn.focus === 'function') {
          startPathsBtn.focus();
        }
      });
    }

    if (!spyBound) {
      spyBound = true;
      window.addEventListener('scroll', () => {
        if (Date.now() < suppressSpyUntil) return;
        setBrowseScrollSpyActive(computeActiveSection());
      }, { passive: true });
      window.addEventListener('resize', () => {
        if (Date.now() < suppressSpyUntil) return;
        setBrowseScrollSpyActive(computeActiveSection());
      }, { passive: true });
    }
  }

  function renderCatalog(cat) {
    catalogData = cat;
    allItems = [];
    itemByPath = {};
    topicById = {};

    (cat.topics || []).forEach(c => {
      topicById[c.id] = c;
    });

    const SECTION_ID_BY_KEY = {
      explainers: 'explainers',
      notebooks: 'notebooks',
      '3d': '3d',
      systemDesign: 'system-design',
      tools: 'tools',
      blog: 'blog',
      concepts: 'concepts',
      papers: 'papers',
      interview: 'interview',
      sites: 'sites'
    };

    const register = (item, collectionKey, secId) => {
      const copy = Object.assign({}, item, {
        _section: collectionKey,
        _sectionId: secId || SECTION_ID_BY_KEY[collectionKey] || collectionKey,
        _haystack: [
          item.title,
          item.author || '',
          item.desc,
          item.date || '',
          (item.tags || []).join(' '),
          (item.keywords || []).join(' '),
          (item.topics || []).join(' '),
          (item.subtopics || []).join(' ')
        ].join(' '),
        _els: []
      });
      allItems.push(copy);
      itemByPath[item.path] = copy;
      pageTitleMap[item.path] = item.title;
      return copy;
    };

    const expWrap = document.getElementById('explainers-body');
    const byCat = {};
    (cat.explainers || []).forEach(item => {
      const reg = register(item, 'explainers', 'explainers');
      const cid = (Array.isArray(reg.topics) && reg.topics[0]) || 'other';
      if (!byCat[cid]) byCat[cid] = [];
      byCat[cid].push(reg);
    });

    const renderedCats = new Set();
    (cat.topics || []).forEach(c => {
      const items = byCat[c.id] || [];
      if (!items.length) return;
      renderedCats.add(c.id);
      const grp = document.createElement('div');
      grp.className = 'cat-group';
      grp.dataset.cat = c.id;
      const head = document.createElement('div');
      head.className = 'cat-head';
      const h2 = document.createElement('h3');
      h2.className = 'cat-title';
      h2.textContent = c.title;
      const p = document.createElement('p');
      p.className = 'cat-desc';
      p.textContent = c.desc;
      head.appendChild(h2);
      head.appendChild(p);
      const grid = document.createElement('div');
      grid.className = 'card-grid';
      items.forEach(it => {
        const el = cardEl(it, 'explainers');
        it._els.push(el);
        grid.appendChild(el);
      });
      grp.appendChild(head);
      grp.appendChild(grid);
      expWrap.appendChild(grp);
    });

    Object.keys(byCat).forEach(cid => {
      if (renderedCats.has(cid)) return;
      const items = byCat[cid];
      const grp = document.createElement('div');
      grp.className = 'cat-group';
      grp.dataset.cat = cid;
      const head = document.createElement('div');
      head.className = 'cat-head';
      const h2 = document.createElement('h3');
      h2.className = 'cat-title';
      h2.textContent = cid;
      head.appendChild(h2);
      const grid = document.createElement('div');
      grid.className = 'card-grid';
      items.forEach(it => {
        const el = cardEl(it, 'explainers');
        it._els.push(el);
        grid.appendChild(el);
      });
      grp.appendChild(head);
      grp.appendChild(grid);
      expWrap.appendChild(grp);
    });

    const appendFeatured = (gridId, list, key, featured) => {
      const grid = document.getElementById(gridId);
      if (!grid) return;
      (list || []).forEach(it => {
        const reg = register(it, key, SECTION_ID_BY_KEY[key]);
        const el = cardEl(reg, key, { featured: !!featured });
        reg._els.push(el);
        grid.appendChild(el);
      });
    };

    appendFeatured('grid-notebooks', cat.notebooks, 'notebooks', false);
    appendFeatured('grid-3d', cat['3d'], '3d', true);
    appendFeatured('grid-system-design', cat.systemDesign, 'systemDesign', true);
    appendFeatured('grid-tools', cat.tools, 'tools', true);
    // papers/ is the list itself (linked in the section head), not one more paper
    cat.papers = (cat.papers || []).filter(p => p.path !== 'papers/');
    appendFeatured('grid-papers', cat.papers, 'papers', false);
    appendFeatured('grid-concepts', cat.concepts, 'concepts', false);

    const lBlog = document.getElementById('list-blog');
    const posts = (cat.blog || []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    posts.forEach(p => {
      const reg = register(p, 'blog', 'blog');
      const el = blogRowEl(reg);
      reg._els.push(el);
      lBlog.appendChild(el);
    });

    appendFeatured('grid-interview', cat.interview, 'interview', false);
    appendFeatured('grid-sites', cat.sites, 'sites', false);

    const knownKeys = new Set(['topics', '_upcoming', 'explainers', 'notebooks', '3d', 'systemDesign', 'tools', 'blog', 'concepts', 'interview', 'sites', 'papers']);
    const extraWrap = document.getElementById('extra-sections');
    Object.keys(cat).forEach(key => {
      if (knownKeys.has(key) || !Array.isArray(cat[key]) || !cat[key].length) return;
      const secId = key.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const secLabel = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ');
      const sec = document.createElement('section');
      sec.className = 'portal-section';
      sec.id = secId;
      sec.innerHTML = `<div class="section-head"><div class="section-head-left"><h2 class="section-title">${esc(secLabel)}</h2><span class="section-count" id="count-${esc(secId)}">${cat[key].length}</span></div></div>`;
      const grid = document.createElement('div');
      grid.className = 'card-grid';
      cat[key].forEach(it => {
        const reg = register(it, key, secId);
        const el = cardEl(reg, key);
        reg._els.push(el);
        grid.appendChild(el);
      });
      sec.appendChild(grid);
      extraWrap.appendChild(sec);
    });

    const ownItems = allItems.filter(it => it._section !== 'sites');
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('hero-total-label', ownItems.length + ' Interactive Guides & Tools');
    setTxt('count-notebooks', (cat.notebooks || []).length);
    setTxt('count-explainers', (cat.explainers || []).length);
    setTxt('count-3d', (cat['3d'] || []).length);
    setTxt('count-system-design', (cat.systemDesign || []).length);
    setTxt('count-tools', (cat.tools || []).length);
    setTxt('count-blog', (cat.blog || []).length);
    setTxt('count-papers', (cat.papers || []).length);
    setTxt('count-concepts', (cat.concepts || []).length);
    setTxt('count-interview', (cat.interview || []).length);
    setTxt('count-sites', (cat.sites || []).length);
    setTxt('sb-sites-count', (cat.sites || []).length);
    setTxt('start-explainers-meta', (cat.explainers || []).length + ' interactive guides');
    setTxt('start-paths-meta', LEARNING_PATHS.length + ' topic tracks');

    buildSidebarSkeleton(cat);
    const maybeInitKmap = () => {
      if (isPhoneViewport() || kmapController) return;
      kmapController = createKnowledgeMap(ownItems, cat.topics || [], {
        onTopicToggle: (topicId) => toggleTopic(topicId),
        onClearFilters: () => clearFilters()
      });
      if (kmapController) syncMapFilter();
    };
    maybeInitKmap();
    if (mqPhone && mqPhone.addEventListener) {
      mqPhone.addEventListener('change', () => {
        if (!isPhoneViewport()) {
          if (!kmapController) maybeInitKmap();
          else kmapController.resize();
        }
      });
    }
  }

  function currentMatchingSet() {
    const parsed = expandTerms(state.query);
    if (!parsed.q && !state.topic && !state.subtopic) return null;
    const set = new Set();
    allItems.forEach(item => {
      if (itemMatchesState(item, parsed)) {
        set.add(item.path);
      }
    });
    return set;
  }

  function syncMapFilter() {
    if (!kmapController) return;
    const matchSet = currentMatchingSet();
    const hasActive = Boolean(state.query.trim() || state.topic || state.subtopic || state.learningPath);
    kmapController.setFilter(matchSet, getActivePathIds(), state.topic, hasActive);
  }

  // Deep-dive sub-pages are not catalog items; resolve them to the owning catalog page.
  const ownerItem = (path) => {
    let p = path;
    while (p) {
      if (itemByPath[p]) return itemByPath[p];
      const i = p.replace(/\/$/, '').lastIndexOf('/');
      p = i < 0 ? '' : p.slice(0, i + 1);
    }
    return null;
  };

  const renderDeep = (parsed) => {
    if (!parsed.q || !searchIndex || !searchIndex.length) {
      deepPanel.hidden = true;
      deepList.innerHTML = '';
      if (countDeep) countDeep.textContent = '';
      return 0;
    }
    const hits = [];
    for (let i = 0; i < searchIndex.length; i++) {
      const entry = searchIndex[i];
      if (entry.type === 'page') continue;
      const item = ownerItem(entry.path);
      if (!item || !itemMatchesState(item, null)) continue;
      const s = scoreIndexEntry(entry, parsed);
      if (s > 0) hits.push({ entry, s });
    }
    hits.sort((a, b) => b.s - a.s);
    const top = hits.slice(0, 18);
    if (!top.length) {
      deepPanel.hidden = true;
      deepList.innerHTML = '';
      if (countDeep) countDeep.textContent = '';
      return 0;
    }
    const frag = document.createDocumentFragment();
    for (let i = 0; i < top.length; i++) {
      const e = top[i].entry;
      const a = document.createElement('a');
      a.className = 'deep-hit';
      a.href = e.id ? (e.path + '#' + e.id) : e.path;
      const meta = document.createElement('div');
      meta.className = 'deep-meta';
      const pg = document.createElement('span');
      pg.className = 'deep-page';
      const ownerIt = ownerItem(e.path);
      const format = ownerIt ? FORMAT_LABELS[ownerIt._section] : '';
      pg.textContent = (format ? format + ' · ' : '') + (pageTitleMap[e.path] || (ownerIt && ownerIt.title ? ownerIt.title + ' · ' + e.path.split('/').filter(Boolean).pop().replace(/-/g, ' ') : e.path));
      meta.appendChild(pg);
      if (e.num) {
        const num = document.createElement('span');
        num.className = 'deep-num';
        num.textContent = e.num;
        meta.appendChild(num);
      }
      const hd = document.createElement('div');
      hd.className = 'deep-head';
      hd.innerHTML = hl(e.heading || '', parsed.toks);
      a.appendChild(meta);
      a.appendChild(hd);
      if (e.text) {
        const sn = document.createElement('div');
        sn.className = 'deep-snip';
        sn.innerHTML = hl(snip(e.text, parsed.toks, 68), parsed.toks);
        a.appendChild(sn);
      }
      frag.appendChild(a);
    }
    deepList.innerHTML = '';
    deepList.appendChild(frag);
    deepPanel.hidden = false;
    if (countDeep) countDeep.textContent = top.length;
    return top.length;
  };

  function syncUrl() {
    const url = new URL(location.href);
    const qTrim = state.query.trim();
    if (qTrim) url.searchParams.set('q', qTrim);
    else url.searchParams.delete('q');
    if (state.topic) url.searchParams.set('topic', state.topic);
    else url.searchParams.delete('topic');
    if (state.subtopic) url.searchParams.set('subtopic', state.subtopic);
    else url.searchParams.delete('subtopic');
    url.searchParams.delete('type');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }

  function applyState() {
    const raw = state.query;
    const hasQuery = Boolean(raw.trim());
    clearBtn.hidden = !hasQuery;
    if (searchWrap) searchWrap.classList.toggle('has-query', hasQuery);

    const parsed = expandTerms(raw);
    syncUrl();

    const matchingSet = new Set();
    const secCounts = {
      explainers: 0,
      notebooks: 0,
      '3d': 0,
      'system-design': 0,
      tools: 0,
      blog: 0,
      concepts: 0,
      papers: 0,
      interview: 0,
      sites: 0
    };
    const topicCounts = {};
    const subtopicCounts = {};
    const activeTopicObj = state.topic ? topicById[state.topic] : null;

    (catalogData ? catalogData.topics || [] : []).forEach(c => { topicCounts[c.id] = 0; });
    if (activeTopicObj && Array.isArray(activeTopicObj.subtopics)) {
      activeTopicObj.subtopics.forEach(s => { subtopicCounts[s.id] = 0; });
    }

    let allQueryCount = 0;
    allItems.forEach(item => {
      const fullMatch = itemMatchesState(item, parsed);
      item._els.forEach(el => { el.hidden = !fullMatch; });
      if (fullMatch) {
        matchingSet.add(item.path);
        secCounts[item._sectionId] = (secCounts[item._sectionId] || 0) + 1;
      }
      const queryMatch = itemMatchesState(item, parsed, { ignoreTopic: true, ignoreSubtopic: true });
      if (queryMatch) {
        // Without a search, the same count as the hero: other people's sites are not ours.
        if (hasQuery || item._section !== 'sites') allQueryCount++;
        (Array.isArray(item.topics) ? item.topics : []).forEach(tid => {
          if (Object.prototype.hasOwnProperty.call(topicCounts, tid)) {
            topicCounts[tid]++;
          }
        });
      }
      if (activeTopicObj && itemMatchesState(item, parsed, { ignoreSubtopic: true })) {
        (Array.isArray(item.subtopics) ? item.subtopics : []).forEach(sid => {
          if (Object.prototype.hasOwnProperty.call(subtopicCounts, sid)) {
            subtopicCounts[sid]++;
          }
        });
      }
    });

    const cardHits = matchingSet.size;
    const filterActive = Boolean(parsed.q || state.topic || state.subtopic);

    document.querySelectorAll('.portal-section').forEach(sec => {
      if (sec.id === 'explainers') {
        let expVisible = 0;
        sec.querySelectorAll('.cat-group').forEach(grp => {
          const grid = grp.querySelector('.card-grid');
          let catVis = 0;
          if (grid) {
            grid.querySelectorAll('.card').forEach(c => {
              if (!c.hidden) catVis++;
            });
            grid.classList.toggle('card-grid--single', catVis === 1);
            grid.classList.toggle('card-grid--two', catVis === 2);
          }
          grp.hidden = catVis === 0;
          expVisible += catVis;
        });
        sec.hidden = expVisible === 0;
        const cntEl = document.getElementById('count-explainers');
        if (cntEl) cntEl.textContent = expVisible;
        return;
      }

      const grid = sec.querySelector('.card-grid');
      const blogList = sec.querySelector('.blog-list');
      let secVis = 0;
      sec.querySelectorAll('.card, .blog-row').forEach(el => {
        if (!el.hidden) secVis++;
      });
      if (grid) {
        grid.classList.toggle('card-grid--single', secVis === 1);
        grid.classList.toggle('card-grid--two', secVis === 2);
      }
      if (blogList) {
        blogList.classList.toggle('blog-list--single', secVis === 1);
      }
      sec.hidden = secVis === 0;
      const cntEl = document.getElementById('count-' + sec.id);
      if (cntEl) cntEl.textContent = secVis;
    });

    updateTopBarFormats(secCounts);
    const sbSitesCnt = document.getElementById('sb-sites-count');
    if (sbSitesCnt) sbSitesCnt.textContent = secCounts.sites || 0;
    const sbSitesLink = document.getElementById('sb-sites-link');
    if (sbSitesLink) {
      const sitesEmpty = (secCounts.sites || 0) === 0;
      sbSitesLink.classList.toggle('is-empty', sitesEmpty);
      if (sitesEmpty) sbSitesLink.setAttribute('aria-disabled', 'true');
      else sbSitesLink.removeAttribute('aria-disabled');
    }
    renderSubtopicBar(activeTopicObj, subtopicCounts, activeTopicObj ? topicCounts[activeTopicObj.id] : 0, cardHits);
    renderSidebarControls(topicCounts, subtopicCounts, allQueryCount);
    updateFilterBadge();
    renderLearningPaths();
    syncMapFilter();

    const deepCount = parsed.q ? renderDeep(parsed) : (deepPanel.hidden = true, 0);
    if (parsed.q && !searchIndex) {
      ensureIndex().then(() => applyState());
    }
    const noHits = filterActive && cardHits === 0 && deepCount === 0 && (!parsed.q || searchIndex !== null);
    emptyState.hidden = !noHits;
    if (noHits) {
      emptyText.textContent = raw.trim()
        ? 'No matches for "' + raw.trim() + '".'
        : 'No resources match the selected filters.';
    }
  }

  function clearFilters(opts) {
    state.query = '';
    state.topic = null;
    state.subtopic = null;
    state.learningPath = null;
    if (input) input.value = '';
    applyState();
    if (!opts || !opts.keepDrawerOpen) {
      closeMobileDrawer(true);
    }
  }

  const resetAll = () => {
    clearFilters();
    if (input) input.focus();
  };

  clearBtn.addEventListener('click', () => {
    state.query = '';
    input.value = '';
    applyState();
    input.focus();
  });
  emptyReset.addEventListener('click', resetAll);

  input.addEventListener('input', () => {
    state.query = input.value;
    if (state.query.trim()) ensureIndex();
    applyState();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !mqDesktop.matches && mobileOpen) {
      e.preventDefault();
      closeMobileDrawer(true);
      return;
    }
    if (e.key === '/' && document.activeElement !== input && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault();
        input.focus();
      }
    } else if (e.key === 'Escape' && document.activeElement === input && input.value) {
      state.query = '';
      input.value = '';
      applyState();
    }
  });

  const scrollToInitialHash = () => {
    if (!location.hash || location.hash.length < 2) return;
    let id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch (e) {}
    const target = document.getElementById(id);
    if (target && !target.hidden) {
      if (target.classList.contains('portal-section')) {
        suppressSpyUntil = Date.now() + 60;
        setBrowseScrollSpyActive(target.id);
      }
      requestAnimationFrame(() => {
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
        if (target.classList.contains('portal-section')) {
          setBrowseScrollSpyActive(target.id);
        }
      });
    }
  };

  function hydrateStateFromUrl() {
    const params = new URLSearchParams(location.search);
    state.query = params.get('q') || '';
    if (input) input.value = state.query;

    const urlTopic = params.get('topic');
    state.topic = (urlTopic && topicById[urlTopic]) ? urlTopic : null;

    const urlSub = params.get('subtopic');
    if (state.topic && urlSub) {
      const cat = topicById[state.topic];
      const ok = cat && Array.isArray(cat.subtopics) && cat.subtopics.some(s => s.id === urlSub);
      state.subtopic = ok ? urlSub : null;
    } else {
      state.subtopic = null;
    }
  }

  fetch('catalog.json')
    .then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(cat => {
      renderCatalog(cat);
      hydrateStateFromUrl();
      applyState();
      scrollToInitialHash();
      if (state.query.trim()) {
        ensureIndex().then(() => applyState());
      }
    })
    .catch(() => {
      emptyText.textContent = 'Could not load the catalog.';
      emptyReset.hidden = true;
      emptyState.hidden = false;
    });
})();
