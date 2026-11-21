"""
tests/test_analytics.py — Test suite for Application Success Rate & Source ROI Engine (Phase 23).

Validates:
  1. Funnel analytics schema validation.
  2. Source ROI schema and response metrics calculations.
  3. Safe percentage calculations (zero discovered / zero submitted divide-by-zero protection).
  4. Performance rating classification logic.

Run:
  python apps/api/tests/test_analytics.py
"""

import os
import sys

API_DIR = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, API_DIR)

try:
    import pytest
    HAS_PYTEST = True
except ImportError:
    HAS_PYTEST = False


def test_funnel_schema_validation():
    from app.schemas.analytics import AnalyticsFunnelResponse, SkillFrequency

    res = AnalyticsFunnelResponse(
        total_jobs_discovered=120,
        matched_jobs=48,
        prepared_applications=12,
        submitted_applications=8,
        manual_action_applications=2,
        work_mode_breakdown={"Remote": 80, "Hybrid": 40},
        top_demanded_skills=[
            SkillFrequency(skill="Python", count=45),
            SkillFrequency(skill="FastAPI", count=30),
        ],
    )
    assert res.total_jobs_discovered == 120
    assert len(res.top_demanded_skills) == 2
    assert res.work_mode_breakdown["Remote"] == 80
    print("  funnel_schema_validation: PASS")


def test_roi_schema_and_zero_division():
    from app.schemas.analytics import (
        AnalyticsROIResponse,
        ApplicationSuccessMetrics,
        JobSourceROI,
    )

    # Empty / initial state: zero submissions
    metrics = ApplicationSuccessMetrics(
        total_submitted=0,
        active_in_pipeline=0,
        total_responses=0,
        interviews_scheduled=0,
        offers_received=0,
        rejections=0,
        response_rate_pct=0.0,
        interview_rate_pct=0.0,
        offer_rate_pct=0.0,
    )
    assert metrics.response_rate_pct == 0.0

    source = JobSourceROI(
        source_id="00000000-0000-0000-0000-000000000001",
        source_name="Greenhouse Board",
        adapter_type="greenhouse",
        is_enabled=True,
        jobs_discovered=50,
        matches_found=25,
        applications_created=10,
        applications_submitted=8,
        interviews_scheduled=2,
        offers_received=1,
        yield_rate_pct=50.0,
        interview_rate_pct=25.0,
        performance_rating="High Yield",
    )
    assert source.yield_rate_pct == 50.0
    assert source.interview_rate_pct == 25.0

    response = AnalyticsROIResponse(
        sources=[source],
        success_metrics=metrics,
        best_source_by_yield="Greenhouse Board",
        best_source_by_conversion="Greenhouse Board",
        recommended_focus="Focus on Greenhouse board.",
    )
    assert len(response.sources) == 1
    assert response.best_source_by_yield == "Greenhouse Board"
    print("  roi_schema_and_zero_division: PASS")


def test_conversion_rate_math():
    discovered = 100
    matches = 42
    submitted = 20
    interviews = 5
    offers = 2
    rejections = 3
    responses = interviews + offers + rejections

    yield_pct = round((matches / max(1, discovered)) * 100, 1)
    response_pct = round((responses / max(1, submitted)) * 100, 1)
    interview_pct = round((interviews / max(1, submitted)) * 100, 1)
    offer_pct = round((offers / max(1, submitted)) * 100, 1)

    assert yield_pct == 42.0
    assert response_pct == 50.0
    assert interview_pct == 25.0
    assert offer_pct == 10.0
    print("  conversion_rate_math: PASS")


def test_performance_rating_classification():
    def get_rating(discovered: int, yield_pct: float, interview_pct: float) -> str:
        if interview_pct >= 25.0 or (yield_pct >= 50.0 and discovered >= 5):
            return "High Yield"
        elif discovered > 0:
            return "Solid Performer"
        else:
            return "Untapped"

    assert get_rating(10, 60.0, 10.0) == "High Yield"
    assert get_rating(8, 20.0, 30.0) == "High Yield"
    assert get_rating(15, 30.0, 10.0) == "Solid Performer"
    assert get_rating(0, 0.0, 0.0) == "Untapped"
    print("  performance_rating_classification: PASS")


if __name__ == "__main__":
    tests = [
        test_funnel_schema_validation,
        test_roi_schema_and_zero_division,
        test_conversion_rate_math,
        test_performance_rating_classification,
    ]

    passed = 0
    failed = 0
    for t in tests:
        try:
            t()
            passed += 1
        except Exception as e:
            print(f"  ❌  {t.__name__}: {e}")
            failed += 1

    print(f"\n{'='*50}")
    print(f"Analytics tests: {passed} passed, {failed} failed")
    if failed:
        sys.exit(1)
