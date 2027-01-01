# Number formatters for emails and other server-rendered text.
# A port of front_end/src/utils/formatters/number.ts and prediction.ts:
# keep the two in step, and follow docs/rounding.md for any change.

import math

_SUPERSCRIPT_DIGITS = str.maketrans("-0123456789", "⁻⁰¹²³⁴⁵⁶⁷⁸⁹")


def to_scientific_notation(
    val: float, sigfigs: int, leading_numbers: int = 1, trailing_zeros: bool = True
) -> str:
    if val == 0:
        return "0"

    pow = math.floor(math.log10(abs(val)) + 1e-10) - leading_numbers + 1
    mantissa = f"{val / 10**pow:.{max(0, sigfigs - leading_numbers)}f}"
    # Strip only zeros after a decimal point: "120" keeps its place-holding zero.
    if not trailing_zeros and "." in mantissa:
        mantissa = mantissa.rstrip("0").rstrip(".")

    if pow != 0:
        return f"{mantissa}×10{str(pow).translate(_SUPERSCRIPT_DIGITS)}"
    return mantissa


def abbreviated_number(
    val: float,
    sigfigs: int = 3,
    trailing_zeros: bool = False,
    min_thousands_pow: int = 4,
) -> str:
    if val == 0:
        return "0"

    pow = math.floor(math.log10(abs(val)) + 1e-10)
    # Rounding carries into the next suffix: 999,999 reads 1M, not 1000k.
    if pow >= min_thousands_pow:
        rounded = float(f"{val:.{sigfigs - 1}e}")
        rounded_pow = math.floor(math.log10(abs(rounded)) + 1e-10)
        if rounded_pow > pow:
            val = rounded
            pow = rounded_pow
    if pow >= 15:
        return to_scientific_notation(val, 2, 1, False)

    suffix = ""
    leading_numbers = 1

    if pow >= 12:
        suffix = "T"
        val /= 1e12
        leading_numbers = pow - 11
    elif pow >= 9:
        suffix = "B"
        val /= 1e9
        leading_numbers = pow - 8
    elif pow >= 6:
        suffix = "M"
        val /= 1e6
        leading_numbers = pow - 5
    elif pow >= min_thousands_pow:
        suffix = "k"
        val /= 1e3
        leading_numbers = pow - 2
    elif pow >= -3:
        leading_numbers = pow + 1

    return (
        to_scientific_notation(val, sigfigs, leading_numbers, trailing_zeros) + suffix
    )


def percent_text(probability: float) -> str:
    """A probability as a percent with 1 decimal and no trailing ".0", without
    the "%" sign: 0.12 -> "12", 0.12345 -> "12.3"."""

    text = f"{probability * 100:.1f}"
    return text.rstrip("0").rstrip(".")


def compact_percent_text(probability: float) -> str:
    """A probability as a percent, without the "%" sign, for compact text: a
    whole percent between 5% and 95%, and 1 decimal outside that band. More
    decimals only when 1 still rounds to 0 or 100, so only an exact 0 or 1
    reads "0" or "100". Mirrors getCompactPctText in prediction.ts."""

    percent = probability * 100
    if probability <= 0 or probability >= 1 or 5 <= percent <= 95:
        return str(math.floor(percent + 0.5))
    decimals = 1
    text = f"{percent:.{decimals}f}"
    while float(text) in (0, 100) and decimals < 10:
        decimals += 1
        text = f"{percent:.{decimals}f}"
    return text.rstrip("0").rstrip(".")


def format_value_unit(value, unit):
    if not unit:
        return value

    return f"{value}%" if unit == "%" else f"{value} {unit}"
