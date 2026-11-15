import json
from pathlib import Path

import pytest

from app.services.tariff_repository import TariffConfigurationError, load_tariffs

TARIFFS_PATH = Path(__file__).resolve().parents[1] / "config" / "tariffs.json"

VALID_TARIFFS: dict[str, object] = {
    "currency": "TND",
    "last_update": "2022-12-15",
    "base_fare_millimes": 900,
    "step_millimes": 47,
    "step_meters": 79,
    "waiting_millimes_per_step": None,
    "waiting_step_seconds": None,
    "range_factor_min": 1.0,
    "range_factor_max": 1.2,
    "traffic_multipliers": [
        {"start": "07:00", "end": "09:00", "multiplier": 1.4},
        {"start": "16:30", "end": "19:00", "multiplier": 1.4},
    ],
}


def test_load_current_tariffs() -> None:
    tariffs = load_tariffs(TARIFFS_PATH)

    assert tariffs.currency == "TND"
    assert tariffs.base_fare_millimes == 900
    assert tariffs.waiting_millimes_per_step is None
    assert tariffs.waiting_step_seconds is None
    assert len(tariffs.traffic_multipliers) == 2
    assert tariffs.traffic_multipliers[0].multiplier == 1.4
    assert tariffs.traffic_multipliers[0].start.hour == 7
    assert tariffs.traffic_multipliers[1].start.hour == 16
    assert tariffs.traffic_multipliers[1].start.minute == 30


def test_current_surcharges_have_no_unverified_amounts() -> None:
    tariffs = load_tariffs(TARIFFS_PATH)

    assert tariffs.surcharges.night.enabled is False
    assert tariffs.surcharges.night.verified is False
    assert tariffs.surcharges.night.value.percentage is None
    assert tariffs.surcharges.night.value.start is None
    assert tariffs.surcharges.night.value.end is None

    assert tariffs.surcharges.airport.enabled is False
    assert tariffs.surcharges.airport.verified is False
    assert tariffs.surcharges.airport.value.amount_millimes is None
    assert [zone.name for zone in tariffs.surcharges.airport.value.zones] == [
        "Tunis-Carthage",
        "Monastir Habib Bourguiba",
        "Djerba-Zarzis",
        "Sfax-Thyna",
        "Enfidha-Hammamet",
    ]

    assert tariffs.surcharges.luggage.enabled is False
    assert tariffs.surcharges.luggage.verified is False
    assert tariffs.surcharges.luggage.value.amount_per_bag_millimes is None


def test_load_tariffs_rejects_partial_night_surcharge(
    tmp_path: Path,
) -> None:
    path = tmp_path / "tariffs.json"
    data = {
        **VALID_TARIFFS,
        "surcharges": {
            "night": {
                "enabled": True,
                "verified": False,
                "value": {"percentage": 10, "start": None, "end": None},
            }
        },
    }
    path.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(TariffConfigurationError):
        load_tariffs(path)


def test_load_tariffs_rejects_airport_zone_outside_tunisia(
    tmp_path: Path,
) -> None:
    path = tmp_path / "tariffs.json"
    data = {
        **VALID_TARIFFS,
        "surcharges": {
            "airport": {
                "enabled": True,
                "verified": False,
                "value": {
                    "amount_millimes": None,
                    "zones": [
                        {
                            "name": "Paris",
                            "lat": 48.8566,
                            "lon": 2.3522,
                            "radius_m": 3000,
                        }
                    ],
                },
            }
        },
    }
    path.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(TariffConfigurationError):
        load_tariffs(path)


def test_load_tariffs_rejects_missing_file(tmp_path: Path) -> None:
    with pytest.raises(TariffConfigurationError):
        load_tariffs(tmp_path / "missing.json")


def test_load_tariffs_rejects_invalid_json(tmp_path: Path) -> None:
    path = tmp_path / "tariffs.json"
    path.write_text("{not-json", encoding="utf-8")

    with pytest.raises(TariffConfigurationError):
        load_tariffs(path)


def test_load_tariffs_rejects_invalid_values(tmp_path: Path) -> None:
    path = tmp_path / "tariffs.json"
    data = {**VALID_TARIFFS, "step_meters": 0}
    path.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(TariffConfigurationError):
        load_tariffs(path)


def test_load_tariffs_rejects_incomplete_waiting_configuration(
    tmp_path: Path,
) -> None:
    path = tmp_path / "tariffs.json"
    data = {**VALID_TARIFFS, "waiting_step_seconds": 60}
    path.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(TariffConfigurationError):
        load_tariffs(path)


def test_load_tariffs_rejects_overlapping_traffic_periods(
    tmp_path: Path,
) -> None:
    path = tmp_path / "tariffs.json"
    data = {
        **VALID_TARIFFS,
        "traffic_multipliers": [
            {"start": "07:00", "end": "10:00", "multiplier": 1.4},
            {"start": "09:30", "end": "11:00", "multiplier": 1.3},
        ],
    }
    path.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(TariffConfigurationError):
        load_tariffs(path)


def test_load_tariffs_rejects_invalid_traffic_multiplier(
    tmp_path: Path,
) -> None:
    path = tmp_path / "tariffs.json"
    data = {
        **VALID_TARIFFS,
        "traffic_multipliers": [
            {"start": "07:00", "end": "09:00", "multiplier": 0.8}
        ],
    }
    path.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(TariffConfigurationError):
        load_tariffs(path)
