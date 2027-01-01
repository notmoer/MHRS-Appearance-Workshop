"""Regression tests for the narrow PMX control-weight repair."""
from copy import deepcopy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from control279 import repair


class ControlRepairTests(unittest.TestCase):
    def setUp(self):
        self.valid = {'Waist_00', 'Spine_01'}
        self.bones = [
            dict(index=0, name='操作中心', en_name='view cnt', target=None,
                 parent=-1, anchor=False, match='control', route='unmapped'),
            dict(index=1, name='下半身', en_name='', target='Waist_00',
                 parent=-1, anchor=True, match='alias', route='direct'),
            dict(index=2, name='上半身', en_name='', target='Spine_01',
                 parent=1, anchor=True, match='alias', route='direct'),
            dict(index=3, name='不明', en_name='', target=None,
                 parent=-1, anchor=False, match='unknown', route='unmapped'),
            dict(index=4, name='飾り', en_name='', target='Accessory_00',
                 parent=1, anchor=True, match='alias', route='direct'),
            dict(index=5, name='補助', en_name='', target='Spine_01',
                 parent=2, anchor=False, match='unknown', route='parent'),
        ]

    def checked(self, rows, repaired, blocked=None):
        before = deepcopy((rows, self.bones, self.valid))
        result, info = repair(rows, self.bones, self.valid)
        self.assertEqual((rows, self.bones, self.valid), before)
        self.assertEqual(len(result), len(rows))
        for key in ('repaired', 'blocked'):
            self.assertIs(type(info[key]), int)
        self.assertEqual(info['repaired'], repaired)
        if blocked is not None:
            self.assertEqual(info['blocked'], blocked)
        return result

    def test_vertex_11644_and_six_more_are_the_only_changes(self):
        # Synthetic neighbours: keep the reported vertex and weight exact.
        rows = [[(2, 0.375), (1, 0.625)] for _ in range(11646)]
        affected = (1, 3, 7, 12, 33, 91, 11644)
        for i in affected:
            rows[i] = [(1, 0.9478687), (0, 0.0521313)]
        result = self.checked(rows, 7, 0)
        self.assertEqual([i for i in range(len(rows)) if result[i] != rows[i]],
                         list(affected))
        for i in affected:
            self.assertEqual(result[i], [(1, 1.0)])
        self.assertEqual(self.checked(result, 0, 0), result)

    def test_empty_english_name_and_inherited_target_keep_source_ratio(self):
        self.bones[0]['en_name'] = ''
        rows = [[(1, 0.2), (0, 0.4), (5, 0.4)]]
        row, = self.checked(rows, 1, 0)
        self.assertEqual(len(row), 2)
        self.assertAlmostEqual(dict(row)[1], 1 / 3)
        self.assertAlmostEqual(dict(row)[5], 2 / 3)

    def test_each_control_field_is_required(self):
        rows = [[(0, 0.1), (1, 0.9)]]
        for key, value in [('parent', 1), ('route', 'parent'),
                           ('match', 'unknown'), ('name', '操作中心補助'),
                           ('en_name', 'view cnt extra')]:
            with self.subTest(field=key):
                original = self.bones[0][key]
                self.bones[0][key] = value
                self.assertEqual(self.checked(rows, 0), rows)
                self.bones[0][key] = original

    def test_unrelated_unmapped_bone_is_not_removed(self):
        rows = [[(3, 0.05), (2, 0.95)]]
        self.assertEqual(self.checked(rows, 0), rows)

    def test_blocked_rows_are_preserved_whole(self):
        rows = [
            [(0, 0.05), (3, 0.05), (1, 0.9)],  # other unmapped bone
            [(0, 0.1)],                         # no remaining influence
            [(0, 0.1), (1, 0.0)],               # no positive weight
            [(0, 0.1), (4, 0.2), (2, 0.7)],     # anchored, not humanoid
            [(0, 0.5), (1, 0.5)],               # exclusive limit
            [(0, 0.6), (1, 0.4)],
            [(0, 0.25), (1, 0.5), (0, 0.25)],   # limit applies to total
        ]
        self.assertEqual(self.checked(rows, 0, len(rows)), rows)

    def test_direct_anchor_required_for_each_target(self):
        rows = [[(0, 0.05), (1, 0.45), (5, 0.5)]]
        for change in ({'anchor': False}, {'route': 'parent'}):
            with self.subTest(change=change):
                original = self.bones[2]
                self.bones[2] = dict(original, **change)
                self.assertEqual(self.checked(rows, 0, 1), rows)
                self.bones[2] = original

    def test_clean_weights_are_not_normalized_or_reordered(self):
        rows = [[(2, 0.21), (1, 0.78)], [(1, 1.0)]]
        self.assertEqual(self.checked(rows, 0, 0), rows)


if __name__ == '__main__':
    unittest.main()
