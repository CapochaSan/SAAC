import pytest

from app.utils.phone import format_whatsapp_url, sanitize_phone


@pytest.mark.parametrize(
    ("raw", "expected_clean", "expected_wa"),
    [
        ("3514595252.0", "3514595252", "https://wa.me/5493514595252"),
        (3514595252.0, "3514595252", "https://wa.me/5493514595252"),
        ("3.514595252e+9", "3514595252", "https://wa.me/5493514595252"),
        ("3572501703.00", "3572501703", "https://wa.me/5493572501703"),
        ("0351 15 459-5252", "0351154595252", "https://wa.me/5493514595252"),
        ("+54 9 351 459-5252", "+5493514595252", "https://wa.me/5493514595252"),
        ("543514595252", "543514595252", "https://wa.me/5493514595252"),
        ("3514595252", "3514595252", "https://wa.me/5493514595252"),
        ("+55 48 99999-9999", "+5548999999999", "https://wa.me/5548999999999"),
        ("", None, None),
        ("   ", None, None),
        (None, None, None),
        ("abc", None, None),
    ],
)
def test_sanitize_phone_and_whatsapp_url(raw, expected_clean, expected_wa):
    assert sanitize_phone(raw) == expected_clean
    assert format_whatsapp_url(raw) == expected_wa


def test_format_whatsapp_url_with_message():
    assert (
        format_whatsapp_url("3514595252", "Hola mundo!")
        == "https://wa.me/5493514595252?text=Hola%20mundo%21"
    )
