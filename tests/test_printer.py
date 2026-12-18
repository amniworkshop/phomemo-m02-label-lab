"""Protocol tests — no printer needed.  Run:  python -m pytest tests  (or python tests/test_printer.py)"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from labellab import printer  # noqa: E402


def test_header_footer():
    bmp = printer.Bitmap(48, 10, bytes(480))
    pk = printer.build_job(bmp)
    assert pk[0] == b"\x1b\x40\x1b\x61\x01\x1f\x11\x02\x04"
    assert pk[-1].startswith(b"\x1b\x64\x02\x1b\x64\x02")


def test_raster_blocks_split_at_255():
    bmp = printer.Bitmap(48, 600, bytes(48 * 600))
    blocks = printer.raster_blocks(bmp)
    assert [int.from_bytes(b[6:8], "little") for b in blocks] == [255, 255, 90]
    for b in blocks:
        assert b[:4] == b"\x1d\x76\x30\x00"
        assert int.from_bytes(b[4:6], "little") == 48
        assert len(b) == 8 + 48 * int.from_bytes(b[6:8], "little")


def test_line_feed_byte_is_escaped():
    bmp = printer.Bitmap(1, 1, b"\x0a")
    assert printer.raster_blocks(bmp)[0][-1] == 0x14


def test_density_clamped():
    assert printer.density_cmd(9) == b"\x1b\x4e\x04\x05"
    assert printer.build_job(printer.Bitmap(1, 1, b"\x00"), density=3)[1] == b"\x1b\x4e\x04\x03"


def test_bad_bitmap_size():
    try:
        printer.Bitmap(48, 2, bytes(10))
    except ValueError:
        return
    raise AssertionError("expected ValueError")


def test_test_pattern():
    bmp = printer.test_pattern(384)
    assert bmp.width_bytes == 48 and len(bmp.data) == 48 * bmp.height


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
