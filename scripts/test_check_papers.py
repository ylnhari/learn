"""Cases a review used to get past the StrategyQA caption rule."""

import unittest

from check_papers import strategyqa_faults

CASES = {
    "percent spelled out": ("step('solved 75.6 percent of StrategyQA.', [beat(1, s)]) // 77.8", 1),
    "note only in a comment": ("step('solved 75.6% of StrategyQA.', [\n  // '77.8%'\n  beat(1, s)])", 1),
    "caption in a variable": ("var caps = ['solved 75.6% of it']; step(cap, [])", 1),
    "double quotes": ('step("75.6%", [])', 1),
    "noted": ("step('75.6% (77.8% in a table)', [])", 0),
    "chart data": ("bars([['x', 75.6, 'good']])", 0),
}


class StrategyQaCaption(unittest.TestCase):
    def test_cases(self):
        for name, (video, faults) in CASES.items():
            with self.subTest(name):
                self.assertEqual(len(strategyqa_faults(video)), faults)
