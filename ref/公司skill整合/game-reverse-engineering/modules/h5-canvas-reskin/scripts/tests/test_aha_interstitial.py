"""Specification examples only. No SDK, game, ad request or production clock."""
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

spec = importlib.util.spec_from_file_location("checklist", Path(__file__).parents[1]/"aha_checklist.py")
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)


class Session:
    """Isolated oracle for QA cases. Day values are local calendar ordinals."""
    def __init__(self, store, day=1):
        self.store = store
        self.busy = False
        self.window = None
        self.enter(day)

    def enter(self, day):
        s = self.store
        self.day = day
        self.window = None
        if day > s["highest"]:
            s.update(highest=day, active=0)

    def advance(self, seconds, phase="play"):
        # Split the test timeline at every midnight and phase change.
        if phase == "play" and self.day == self.store["highest"]:
            self.store["active"] += seconds

    def gate(self, now):
        s = self.store
        floor = (360,240,180)[max(0,min(2,self.day-s["first"]))]
        valid = self.day == s["highest"] and now >= s["clock"]
        s["clock"] = max(s["clock"],now)
        return (valid and s["active"] >= floor
                and (s["last"] is None or now-s["last"] >= 120))

    def attempt(self, key, now, point="A", event="win", *, success=True, credited=True,
                reward=True, linked=True, finished=True, natural=True, first=False,
                novice=False, host=True, merge=False, building=None, special=False):
        s = self.store
        if not key or key in s["settled"]:
            return False
        # One terminal evaluation per settlement, including a missed window.
        s["settled"].add(key)
        valid = event in ("win","level_clear","hard_task") and success
        if merge:
            valid = event == "renovated" and success and building == 2 and special and reward
        if not valid or (reward and not (credited and linked)):
            return False
        if reward:
            s["grants"].append(key)
        if (not finished or not natural or first or novice or not host
                or point not in ("A","B") or self.busy or not self.gate(now)):
            return False
        self.busy = True
        self.window = key
        s["requests"].append(key)
        return True

    def leave(self):
        self.window = None
        self.busy = False

    def ready(self, key, now):
        return self.window == key and self.busy and self.gate(now)

    def receipt(self, identity, event, started):
        s = self.store
        if event == "shown" and identity not in s["seen"]:
            s["seen"].add(identity)
            s["last"] = started if s["last"] is None else max(started, s["last"])


class InterstitialSpec(unittest.TestCase):
    def setUp(self):
        self.store = dict(first=1,highest=1,clock=0,active=0,last=None,seen=set(),
                          grants=[],settled=set(),requests=[])
        self.s = Session(self.store)

    def test_daily_boundaries_and_skipped_days(self):
        for day,limit in [(1,360),(2,240),(3,180),(4,180),(17,180)]:
            with self.subTest(day=day):
                s=Session(self.store,day)
                s.advance(limit-1)
                self.assertFalse(s.attempt(f"early-{day}",day*1000))
                s=Session(self.store,day)
                s.advance(1)
                self.assertFalse(s.attempt(f"timer-{day}",day*1000+1,event="timer"))
                self.assertTrue(s.attempt(f"ok-{day}",day*1000+2))

    def test_first_day_resume_and_activity(self):
        self.s.advance(200)
        for phase in ("load","background","ad","idle"):
            self.s.advance(600,phase)
        other = Session(self.store)
        other.advance(159)
        self.assertEqual(self.store["active"],359)
        self.assertFalse(other.attempt("before",3000))
        other.advance(1)
        self.assertFalse(other.attempt("before",3001))
        self.assertTrue(other.attempt("after",3002))

    def test_midnight_and_rollback(self):
        self.s.advance(380)
        self.s.enter(2)
        self.s.advance(1)
        self.assertEqual(self.store["active"],1)
        self.s.enter(3)
        self.assertEqual(self.store["active"],0)
        self.s.advance(179)
        rolled=Session(self.store,2)
        rolled.advance(500)
        self.assertFalse(rolled.attempt("back",400))
        later=Session(self.store,3)
        self.assertEqual(self.store["active"],179)
        later.advance(1)
        self.assertFalse(later.attempt("clock_back",399))
        self.assertTrue(later.attempt("restored",401))

    def test_interval_across_points_restart_and_midnight(self):
        self.s.advance(360)
        self.assertTrue(self.s.attempt("settleA",1000))
        self.s.receipt("A1","shown",1000)
        other=Session(self.store)
        self.assertFalse(other.attempt("B1",1119,"B"))
        self.assertFalse(other.attempt("B2",1120,"B",event="timer"))
        self.assertTrue(other.attempt("B3",1120,"B"))
        other.receipt("B3","shown",1120)
        fresh=Session(self.store,2)
        self.assertEqual(self.store["last"],1120)
        self.assertFalse(fresh.attempt("A2",1240))
        fresh.advance(240)
        self.assertTrue(fresh.attempt("A3",1480))

    def test_receipt_and_one_attempt(self):
        self.s.advance(360)
        self.assertTrue(self.s.attempt("won",900))
        for event in ("request","loaded","no_fill","skip","timeout"):
            self.s.receipt("A0",event,1000)
            self.assertIsNone(self.store["last"])
        self.s.leave()
        self.assertFalse(self.s.attempt("won",1100,"B"))
        self.assertFalse(Session(self.store).attempt("won",1300))
        self.assertEqual(self.store["requests"],["won"])
        self.assertEqual(self.store["grants"],["won"])
        self.s.receipt("A1","shown",1400)
        for event in ("closed","shown","shown"):
            self.s.receipt("A1",event,1600)
        self.s.receipt("A2","no_fill",1601)
        self.s.receipt("older","shown",980)
        self.assertEqual(self.store["last"],1400)

    def test_window_lost_no_queue(self):
        self.s.advance(360)
        for i,reason in enumerate(("input","background","transition","timeout")):
            ts=1000+i*10
            self.assertTrue(self.s.attempt(reason,ts))
            self.s.leave()
            self.assertFalse(self.s.ready(reason,ts+1))
            self.assertFalse(self.s.attempt(reason,ts+2))
        self.assertTrue(self.s.attempt("next_real_win",2000))
        self.assertFalse(self.s.ready("transition",2001))
        self.assertTrue(self.s.ready("next_real_win",2002))

    def test_false_event_and_stricter_rules(self):
        self.s.advance(361)
        for event in ("timer","foreground","input","reward","popup","open","next","loss","run_end"):
            self.assertFalse(self.s.attempt(event,1000,event=event))
        for i,guard in enumerate([dict(first=True),dict(novice=True),dict(host=False),
                                  dict(success=False),dict(credited=False),dict(linked=False),
                                  dict(finished=False),dict(natural=False)]):
            self.assertFalse(self.s.attempt(f"bad{i}",1000,**guard))
        self.assertFalse(self.s.attempt("",1000))
        self.s.receipt("opt","rewarded",999)
        self.s.receipt("banner","banner",999)
        self.assertTrue(self.s.attempt("hard",1000,event="hard_task",reward=False))
        self.assertFalse(self.s.attempt("busy",1001,"B"))

    def test_merge_town_only_real_second_renovation(self):
        self.s.advance(360)
        valid=dict(event="renovated",merge=True,building=2,special=True)
        for i,change in enumerate([dict(event="next"),dict(event="step2"),dict(event="region_grant"),
                                   dict(event="win"),dict(building=1),dict(building=3),dict(special=False),
                                   dict(success=False),dict(credited=False),dict(linked=False),
                                   dict(reward=False),dict(finished=False)]):
            self.assertFalse(self.s.attempt(f"wrong{i}",1000,**(valid|change)))
        self.assertEqual(self.store["requests"],[])
        self.assertTrue(self.s.attempt("second",1000,**valid))
        self.s.leave()
        self.assertFalse(Session(self.store).attempt("second",1200,**valid))
        self.assertEqual(self.store["requests"],["second"])

    def test_ledger_and_policy_are_in_sync(self):
        policy = Path(__file__).parents[3]/"sdk-replacement/references/aha-commercialization-policy.md"
        doc = policy.read_text("utf8")
        for token in ("**360 秒**","**240 秒**","**180 秒**","**120 秒**","359 秒","239 秒","179 秒","119 秒","merge_town",*c.INTERSTITIAL_CASES):
            self.assertIn(token,doc)
        with TemporaryDirectory() as tmp:
            p = Path(tmp)
            d = c.init(p,"runner")
            evidence = p/"mock.md"
            evidence.write_text("fixture only",encoding="utf8")
            rule = d.pop("interstitial")
            with self.assertRaises(ValueError):
                c.interstitial_check(p,d,"36")
            d["interstitial"]=rule
            rule.update(enabled=False)
            with self.assertRaises(ValueError):
                c.interstitial_check(p,d,"37")
            rule.update(reason="fixture has Banner only")
            c.interstitial_check(p,d,"37")
            rule.update(enabled=True,policy=evidence.name)
            c.interstitial_check(p,d,"36")
            for key in c.INTERSTITIAL_CASES:
                with self.assertRaisesRegex(ValueError,key):
                    c.interstitial_check(p,d,"37")
                rule["cases"][key]=evidence.name
            c.interstitial_check(p,d,"37")
            row=d["rows"][36]
            row.update(scope="test",status="不适用",reason="test")
            with self.assertRaises(ValueError):
                c.row_check(p,d,row)
            for name,profile in [("Merge Town",""),("Merge_Town",""),("alias","merge_town")]:
                d["project"]["name"]=name
                rule["profile"]=profile
                for enabled in (True,False):
                    rule["enabled"]=enabled
                    with self.assertRaisesRegex(ValueError,"merge_town"):
                        c.interstitial_check(p,d,"37")
                    rule["cases"]["merge_town"]=evidence.name
                    c.interstitial_check(p,d,"37")
                    del rule["cases"]["merge_town"]
            rule["enabled"]=True
            evidence.unlink()
            with self.assertRaises(ValueError):
                c.interstitial_check(p,d,"36")
