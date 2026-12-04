"""Unit tests for medication orders (PRD-0013); EHRBase, CAVE and terminology are mocked."""

from datetime import date, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from pydantic import ValidationError

from src.errors import AllergyConflictError, CompositionNotFoundError, PatientNotFoundError
from src.medications.allergy import blocking, find_allergy_conflicts
from src.medications.flat import (
    MEDICATION_TEMPLATE_ID,
    build_medication_flat,
    parse_medication_flat,
)
from src.medications.schemas import (
    MedicationCode,
    MedicationOrderCreate,
    MedicationOrderResponse,
    MedicationRoute,
    MedicationStatus,
)
from src.medications.service import MedicationService

PATIENT = SimpleNamespace(id="p-1", ehrId="ehr-1")


def cave(substance: str, criticality: str = "high", status: str = "active", id_: str = "c1"):
    return SimpleNamespace(id=id_, substance=substance, criticality=criticality, status=status)


def create_data(**over) -> MedicationOrderCreate:
    base = dict(
        patient_id="p-1",
        medication_name="Paracetamol",
        dose=500,
        dose_unit="mg",
        frequency="twice daily",
        start_date=date(2026, 12, 1),
    )
    return MedicationOrderCreate(**{**base, **over})


def order(**over) -> MedicationOrderResponse:
    base = dict(
        composition_uid=None,
        patient_id="p-1",
        medication_name="Paracetamol",
        dose=500,
        dose_unit="mg",
        frequency="twice daily",
        start_date=date(2026, 12, 1),
        status=MedicationStatus.ACTIVE,
        template_id=MEDICATION_TEMPLATE_ID,
    )
    return MedicationOrderResponse(**{**base, **over})


class TestSchemas:
    def test_dose_must_be_positive(self):
        with pytest.raises(ValidationError):
            create_data(dose=0)

    def test_end_before_start_rejected(self):
        with pytest.raises(ValidationError):
            create_data(end_date=date(2026, 11, 1))

    def test_start_defaults_to_today(self):
        data = MedicationOrderCreate(
            patient_id="p", medication_name="x", dose=1, dose_unit="mg", frequency="daily"
        )
        assert data.start_date == date.today()


class TestAllergyCheck:
    def test_name_match_either_direction(self):
        assert find_allergy_conflicts("Penicillin V", None, [cave("penicillin")])
        assert find_allergy_conflicts("Pen", None, [cave("Penicillin")])

    def test_matches_on_selected_code_display(self):
        code = MedicationCode(
            terminology="http://www.whocc.no/atc", code="J01CE02", display="Phenoxymethylpenicillin"
        )
        assert find_allergy_conflicts("Ospen", code, [cave("penicillin")])

    def test_only_active_entries_count(self):
        assert not find_allergy_conflicts(
            "Penicillin", None, [cave("Penicillin", status="resolved")]
        )

    def test_no_match(self):
        assert not find_allergy_conflicts("Paracetamol", None, [cave("Penicillin")])

    def test_blocking_is_high_criticality_only(self):
        warnings = find_allergy_conflicts(
            "Penicillin",
            None,
            [cave("Penicillin", "low", id_="a"), cave("penicillin", "high", id_="b")],
        )
        assert [w.cave_entry_id for w in blocking(warnings)] == ["b"]


class TestFlat:
    def test_round_trip_free_text(self):
        o = order(
            route=MedicationRoute.ORAL,
            instructions="after meals",
            encounter_id="e-1",
            end_date=date(2099, 1, 1),
        )
        parsed = parse_medication_flat(build_medication_flat(o), "uid::sys::1", "p-1")
        assert parsed is not None
        assert parsed.medication_name == "Paracetamol"
        assert parsed.medication_code is None
        assert (parsed.dose, parsed.dose_unit) == (500, "mg")
        assert parsed.frequency == "twice daily"
        assert parsed.route is MedicationRoute.ORAL
        assert parsed.instructions == "after meals"
        assert parsed.encounter_id == "e-1"
        assert parsed.start_date == date(2026, 12, 1)
        assert parsed.status is MedicationStatus.ACTIVE
        assert parsed.composition_uid == "uid::sys::1"

    def test_free_text_uses_bare_path_and_coded_uses_suffixes(self):
        free = build_medication_flat(order())
        assert any(k.endswith("/medicine") for k in free)
        assert not any(k.endswith("/medicine|value") for k in free)  # DV_TEXT: no |value
        coded = build_medication_flat(
            order(
                medication_code=MedicationCode(
                    terminology="http://www.whocc.no/atc", code="N02BE01", display="paracetamol"
                )
            )
        )
        assert any(k.endswith("/medicine|code") for k in coded)
        assert any(k.endswith("/medicine|terminology") for k in coded)
        assert not any(k.endswith("/medicine") for k in coded)

    def test_round_trip_coded(self):
        code = MedicationCode(
            terminology="http://www.whocc.no/atc", code="N02BE01", display="paracetamol"
        )
        parsed = parse_medication_flat(
            build_medication_flat(order(medication_code=code)), "u", "p-1"
        )
        assert parsed is not None and parsed.medication_code == code
        assert parsed.medication_name == "paracetamol"

    def test_stopped_round_trip(self):
        o = order(
            status=MedicationStatus.STOPPED,
            stop_reason="adverse effect",
            stopped_at="2026-12-04T10:00:00+00:00",
        )
        parsed = parse_medication_flat(build_medication_flat(o), "u", "p-1")
        assert parsed is not None
        assert parsed.status is MedicationStatus.STOPPED
        assert parsed.stop_reason == "adverse effect"

    def test_active_order_past_end_date_is_completed(self):
        o = order(end_date=date.today() - timedelta(days=1))
        parsed = parse_medication_flat(build_medication_flat(o), "u", "p-1")
        assert parsed is not None and parsed.status is MedicationStatus.COMPLETED

    def test_stopped_order_past_end_date_stays_stopped(self):
        o = order(
            end_date=date.today() - timedelta(days=1),
            status=MedicationStatus.STOPPED,
            stop_reason="x",
        )
        parsed = parse_medication_flat(build_medication_flat(o), "u", "p-1")
        assert parsed is not None and parsed.status is MedicationStatus.STOPPED

    def test_non_medication_composition_is_ignored(self):
        assert parse_medication_flat({"something/else": "x"}, "u", "p-1") is None


@pytest.fixture
def mocks():
    with (
        patch(
            "src.medications.service.find_patient_by_id", new=AsyncMock(return_value=PATIENT)
        ) as find,
        patch("src.medications.service.ehrbase_client") as ehr,
        patch("src.medications.service.cave_service") as cave_svc,
        patch("src.medications.service.terminology_client") as tx,
    ):
        ehr.create_composition = AsyncMock(return_value={"compositionUid": "uid-1::sys::1"})
        ehr.update_composition = AsyncMock(return_value={"compositionUid": "uid-1::sys::2"})
        ehr.execute_aql = AsyncMock(return_value={"rows": []})
        ehr.get_composition_formatted = AsyncMock()
        cave_svc.get_cave_summary = AsyncMock(return_value=SimpleNamespace(entries=[]))
        tx.expand = AsyncMock(return_value={})
        yield SimpleNamespace(find=find, ehr=ehr, cave=cave_svc, tx=tx)


class TestCreate:
    @pytest.mark.asyncio
    async def test_persists_a_composition_and_returns_its_uid(self, mocks):
        result = await MedicationService().create_medication_order(create_data(), "Dr. Who")
        assert result.composition_uid == "uid-1::sys::1"
        assert result.status is MedicationStatus.ACTIVE
        kwargs = mocks.ehr.create_composition.await_args.kwargs
        assert kwargs["ehr_id"] == "ehr-1"
        assert kwargs["template_id"] == MEDICATION_TEMPLATE_ID
        assert (
            kwargs["composition"][
                next(k for k in kwargs["composition"] if k.endswith("/composer|name"))
            ]
            == "Dr. Who"
        )

    @pytest.mark.asyncio
    async def test_unknown_patient(self, mocks):
        mocks.find.return_value = None
        with pytest.raises(PatientNotFoundError):
            await MedicationService().create_medication_order(create_data())
        mocks.ehr.create_composition.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_high_criticality_conflict_blocks_until_acknowledged(self, mocks):
        mocks.cave.get_cave_summary.return_value = SimpleNamespace(
            entries=[cave("Paracetamol", "high")]
        )
        with pytest.raises(AllergyConflictError) as exc:
            await MedicationService().create_medication_order(create_data())
        assert exc.value.details["allergy_warnings"][0]["substance"] == "Paracetamol"
        mocks.ehr.create_composition.assert_not_awaited()

        result = await MedicationService().create_medication_order(
            create_data(acknowledge_allergy_warning=True)
        )
        assert result.composition_uid is not None
        assert result.allergy_warnings[0].criticality == "high"

    @pytest.mark.asyncio
    async def test_low_criticality_conflict_only_warns(self, mocks):
        mocks.cave.get_cave_summary.return_value = SimpleNamespace(
            entries=[cave("Paracetamol", "low")]
        )
        result = await MedicationService().create_medication_order(create_data())
        assert result.composition_uid is not None
        assert [w.criticality for w in result.allergy_warnings] == ["low"]


class TestListAndStop:
    def _stored(self, **over):
        return build_medication_flat(order(**over))

    @pytest.mark.asyncio
    async def test_list_filters_active_and_past(self, mocks):
        mocks.ehr.execute_aql.return_value = {"rows": [["a::s::1", "t"], ["b::s::1", "t"]]}
        mocks.ehr.get_composition_formatted.side_effect = [
            self._stored(),
            self._stored(status=MedicationStatus.STOPPED, stop_reason="x"),
        ]
        svc = MedicationService()
        everything = await svc.list_medications("p-1")
        assert everything.total == 2
        mocks.ehr.get_composition_formatted.side_effect = [
            self._stored(),
            self._stored(status=MedicationStatus.STOPPED, stop_reason="x"),
        ]
        assert (await svc.list_medications("p-1", "active")).total == 1
        mocks.ehr.get_composition_formatted.side_effect = [
            self._stored(),
            self._stored(status=MedicationStatus.STOPPED, stop_reason="x"),
        ]
        past = await svc.list_medications("p-1", "past")
        assert [o.status for o in past.items] == [MedicationStatus.STOPPED]

    @pytest.mark.asyncio
    async def test_stop_commits_a_new_version(self, mocks):
        mocks.ehr.get_composition_formatted.return_value = self._stored()
        result = await MedicationService().stop_medication("p-1", "uid-1::sys::1", "adverse effect")
        assert result.status is MedicationStatus.STOPPED
        assert result.stop_reason == "adverse effect"
        assert result.stopped_at
        assert result.composition_uid == "uid-1::sys::2"
        kwargs = mocks.ehr.update_composition.await_args.kwargs
        assert kwargs["composition_uid"] == "uid-1::sys::1"
        assert any(v == "stopped" for v in kwargs["composition"].values())

    @pytest.mark.asyncio
    async def test_stopping_twice_is_a_no_op(self, mocks):
        mocks.ehr.get_composition_formatted.return_value = self._stored(
            status=MedicationStatus.STOPPED, stop_reason="x"
        )
        await MedicationService().stop_medication("p-1", "uid-1::sys::1", "again")
        mocks.ehr.update_composition.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_stop_of_a_non_order_composition(self, mocks):
        mocks.ehr.get_composition_formatted.return_value = {"x": "y"}
        with pytest.raises(CompositionNotFoundError):
            await MedicationService().stop_medication("p-1", "uid-9::sys::1", "r")


class TestLookup:
    @pytest.mark.asyncio
    async def test_maps_fhir_expansion(self, mocks):
        mocks.tx.expand.return_value = {
            "expansion": {
                "contains": [
                    {
                        "system": "http://www.whocc.no/atc",
                        "code": "N02BE01",
                        "display": "paracetamol",
                    },
                    {"code": "N02BE51"},
                    {"display": "no code"},
                ]
            }
        }
        result = await MedicationService().lookup_drugs("paracet")
        assert [(i.code, i.display) for i in result.items] == [
            ("N02BE01", "paracetamol"),
            ("N02BE51", "N02BE51"),
        ]

    @pytest.mark.asyncio
    async def test_short_query_skips_the_upstream_call(self, mocks):
        assert (await MedicationService().lookup_drugs(" p ")).items == []
        mocks.tx.expand.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_upstream_error_yields_no_results(self, mocks):
        mocks.tx.expand.return_value = {"resourceType": "OperationOutcome", "issue": []}
        assert (await MedicationService().lookup_drugs("paracetamol")).items == []
