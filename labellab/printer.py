"""Phomemo M02-family raster protocol (ESC/POS dialect) over a Bluetooth serial port.

Byte sequences follow vivier/phomemo-tools (CUPS driver, M02) and
theacodes/phomemo_m02s (M02S):

    header  : ESC @  ESC a 1  US 0x11 0x02 0x04
    raster  : GS v 0 m  xL xH  yL yH  <data>       (<= 255 rows per block)
    footer  : ESC d 2  ESC d 2  US 0x11 0x08  US 0x11 0x0E  US 0x11 0x07  US 0x11 0x09
"""
from __future__ import annotations

import time
from dataclasses import dataclass

ESC, GS, US = 0x1B, 0x1D, 0x1F

HEADER = bytes([ESC, 0x40, ESC, 0x61, 0x01, US, 0x11, 0x02, 0x04])
FOOTER = bytes([ESC, 0x64, 0x02, ESC, 0x64, 0x02,
                US, 0x11, 0x08, US, 0x11, 0x0E, US, 0x11, 0x07, US, 0x11, 0x09])
MAX_BLOCK_ROWS = 255


@dataclass
class Bitmap:
    """1-bit image, rows packed MSB-first, 1 = black dot."""
    width_bytes: int
    height: int
    data: bytes

    def __post_init__(self) -> None:
        if len(self.data) != self.width_bytes * self.height:
            raise ValueError(
                f"bitmap data is {len(self.data)} bytes, expected "
                f"{self.width_bytes} x {self.height} = {self.width_bytes * self.height}")


def density_cmd(level: int) -> bytes:
    """Print darkness (ESC N 0x04 n). Phomemo's apps use small integers; 1..5 here."""
    level = max(1, min(5, int(level)))
    return bytes([ESC, 0x4E, 0x04, level])


def raster_blocks(bmp: Bitmap) -> list[bytes]:
    out = []
    wb = bmp.width_bytes
    for top in range(0, bmp.height, MAX_BLOCK_ROWS):
        rows = min(MAX_BLOCK_ROWS, bmp.height - top)
        chunk = bytearray(bmp.data[top * wb:(top + rows) * wb])
        # The M02 firmware is known to mis-handle a lone 0x0A in raster data
        # (treats it as a line feed). phomemo-tools swaps it for 0x14 — a
        # one-dot difference that is invisible in practice.
        chunk = chunk.replace(b"\x0a", b"\x14")
        out.append(bytes([GS, 0x76, 0x30, 0x00]) + wb.to_bytes(2, "little")
                   + rows.to_bytes(2, "little") + bytes(chunk))
    return out


def build_job(bmp: Bitmap, density: int | None = None) -> list[bytes]:
    """Return the job as a list of packets (send them in order)."""
    packets = [HEADER]
    if density:
        packets.append(density_cmd(density))
    packets.extend(raster_blocks(bmp))
    packets.append(FOOTER)
    return packets


class PrinterError(Exception):
    pass


def send(port: str, packets: list[bytes], *, rows: int = 0, chunk: int = 512) -> dict:
    """Open the COM port, stream the job, and keep the link open until the printer is done.

    Windows' Bluetooth COM driver reports writes as finished long before the bytes
    have actually reached the printer (which accepts data only as fast as it
    prints). Closing the port early silently throws the rest of the job away, so
    we (1) wait for the OS output queue to drain and (2) wait for the printer's
    answers to the status queries in FOOTER, which it sends only after it has
    processed everything before them.
    """
    import serial  # imported lazily so the protocol can be unit-tested without pyserial

    try:
        ser = serial.Serial(port, baudrate=115200, timeout=0.2, write_timeout=60)
    except serial.SerialException as e:
        raise PrinterError(
            f"Couldn't open {port}. Is the printer switched on and paired? ({e})") from e
    data = b"".join(packets)
    started = time.time()
    # generous upper bound: ~3 s link setup + ~15 ms per printed row
    deadline = started + 8 + rows * 0.015
    reply = b""
    try:
        time.sleep(0.4)  # let the RFCOMM link come up
        ser.reset_input_buffer()
        for off in range(0, len(data), chunk):
            ser.write(data[off:off + chunk])
            # don't let the OS queue run far ahead of the printer
            while _out_waiting(ser) > 4 * chunk and time.time() < deadline:
                time.sleep(0.01)
        while _out_waiting(ser) > 0 and time.time() < deadline:
            time.sleep(0.02)
        # wait for the footer's query answers = printer has finished the job
        last = time.time()
        while time.time() < deadline:
            got = ser.read(64)
            if got:
                reply += got
                last = time.time()
            elif reply and time.time() - last > 0.8:
                break
        time.sleep(0.2)
    except serial.SerialException as e:
        raise PrinterError(f"Lost connection to {port} while printing ({e})") from e
    finally:
        ser.close()
    return {"bytes": len(data), "acked": bool(reply), "seconds": round(time.time() - started, 1)}


def _out_waiting(ser) -> int:
    try:
        return ser.out_waiting
    except Exception:  # noqa: BLE001 - not supported by every driver
        return 0


def query_info(port: str, timeout: float = 2.5) -> dict:
    """Best-effort status query (firmware / battery / paper). Never raises."""
    import serial

    info: dict = {}
    try:
        with serial.Serial(port, baudrate=115200, timeout=timeout, write_timeout=5) as ser:
            def ask(cmd: bytes, n: int) -> bytes:
                ser.reset_input_buffer()
                ser.write(cmd)
                ser.flush()
                return ser.read(n)

            r = ask(bytes([US, 0x11, 0x07]), 5)
            if len(r) == 5:
                info["firmware"] = f"{r[4]}.{r[3]}.{r[2]}"
            r = ask(bytes([US, 0x11, 0x08]), 3)
            if len(r) == 3:
                info["battery"] = r[2]
            r = ask(bytes([US, 0x11, 0x11]), 3)
            if len(r) == 3:
                info["paper"] = r[2]
            info["ok"] = True
    except Exception as e:  # noqa: BLE001 - status is advisory only
        info["ok"] = False
        info["error"] = str(e)
    return info


def test_pattern(dots: int = 384) -> Bitmap:
    """A border, a diagonal and a checker strip — handy for checking alignment."""
    wb = dots // 8
    h = 160
    px = [[0] * dots for _ in range(h)]
    for y in range(h):
        for x in range(dots):
            border = x < 3 or x >= dots - 3 or y < 3 or y >= h - 3
            diag = abs(x * h // dots - y) < 2
            checker = 60 <= y < 100 and ((x // 16) + (y // 16)) % 2 == 0
            px[y][x] = 1 if (border or diag or checker) else 0
    data = bytearray()
    for row in px:
        for b in range(wb):
            v = 0
            for bit in range(8):
                v |= row[b * 8 + bit] << (7 - bit)
            data.append(v)
    return Bitmap(wb, h, bytes(data))
