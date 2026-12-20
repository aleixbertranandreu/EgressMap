import pytest

from app.net.ssrf import SsrfBlockedError, is_public_ip, validate_public_url


def resolver_for(*ips: str):
    async def resolve(_host: str) -> list[str]:
        return list(ips)

    return resolve


@pytest.mark.parametrize(
    "ip",
    [
        "127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.1.1", "169.254.169.254", "100.64.0.1",
        "0.0.0.0", "224.0.0.1", "::1", "fc00::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:127.0.0.1",
    ],
)  # fmt: skip
def test_non_public_addresses_are_rejected(ip):
    assert not is_public_ip(ip)


@pytest.mark.parametrize("ip", ["8.8.8.8", "142.250.185.200", "2a00:1450:4001:81b::200e"])
def test_public_addresses_are_accepted(ip):
    assert is_public_ip(ip)


@pytest.mark.parametrize(
    "url",
    [
        "ftp://example.com/",
        "file:///etc/passwd",
        "javascript:alert(1)",
        "http://user:pw@example.com/",
        "http://example.com:8080/",
        "http://example.com:22/",
        "http://localhost/",
        "http://printer.local/",
        "http://metadata.internal/",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]/",
        "http:///nohost",
        "",
    ],
)
async def test_dangerous_urls_are_blocked(url):
    with pytest.raises(SsrfBlockedError):
        await validate_public_url(url, resolver=resolver_for("93.184.216.34"))


async def test_hostname_resolving_to_private_ip_is_blocked():
    with pytest.raises(SsrfBlockedError, match="non-public"):
        await validate_public_url("https://evil.test/", resolver=resolver_for("10.1.2.3"))


async def test_one_private_record_among_public_ones_blocks_the_host():
    # DNS-rebinding style answer: a public IP alongside an internal one.
    with pytest.raises(SsrfBlockedError):
        await validate_public_url(
            "https://x.test/", resolver=resolver_for("8.8.8.8", "192.168.0.9")
        )


async def test_public_https_url_is_accepted_and_ips_are_reported():
    target = await validate_public_url(
        "https://Example.COM./path?q=1", resolver=resolver_for("93.184.216.34")
    )
    assert target.host == "example.com" and target.ips == ("93.184.216.34",)
