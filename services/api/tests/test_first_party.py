from app.domain.first_party import is_first_party_tracking


def test_own_tracking_subdomains_are_flagged() -> None:
    assert is_first_party_tracking("adtk-eu.temu.com", "temu.com")
    assert is_first_party_tracking("eu.pftk.temu.com", "temu.com")
    assert is_first_party_tracking("smetrics.example.com", "example.com")
    assert is_first_party_tracking("sgtm.shop.es", "shop.es")


def test_ordinary_own_hosts_are_not_flagged() -> None:
    assert not is_first_party_tracking("www.temu.com", "temu.com")
    assert not is_first_party_tracking("temu.com", "temu.com")
    assert not is_first_party_tracking("static.example.com", "example.com")
    assert not is_first_party_tracking("trackmania.example.com", "example.com")


def test_third_party_hosts_are_never_flagged() -> None:
    assert not is_first_party_tracking("adtk.other.com", "temu.com")
    assert not is_first_party_tracking("pixel.faketemu.com", "temu.com")


def test_content_sections_are_not_mistaken_for_tracking() -> None:
    assert not is_first_party_tracking("insights.alibaba.com", "alibaba.com")
    assert not is_first_party_tracking("events.example.com", "example.com")
