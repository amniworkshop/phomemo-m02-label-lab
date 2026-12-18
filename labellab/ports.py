"""Find the printer's Bluetooth serial (SPP) COM port on Windows.

A paired SPP device creates two COM ports on Windows: an *outgoing* one (its
hardware id carries the device's MAC address) and an *incoming* one (MAC of all
zeros). Only the outgoing port can print. We also look up the Bluetooth device
name in the registry so the UI can say "M02 (COM5)" instead of just "COM5".
"""
from __future__ import annotations

import re
import sys

MAC_RE = re.compile(r"&([0-9A-F]{12})_", re.I)


def _bt_names() -> dict[str, str]:
    names: dict[str, str] = {}
    if sys.platform != "win32":
        return names
    try:
        import winreg

        base = r"SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices"
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, base) as root:
            i = 0
            while True:
                try:
                    mac = winreg.EnumKey(root, i)
                except OSError:
                    break
                i += 1
                try:
                    with winreg.OpenKey(root, mac) as dev:
                        raw, _ = winreg.QueryValueEx(dev, "Name")
                        if isinstance(raw, bytes):
                            raw = raw.split(b"\x00", 1)[0].decode("utf-8", "replace")
                        names[mac.upper()] = str(raw)
                except OSError:
                    pass
    except Exception:  # noqa: BLE001 - names are cosmetic
        pass
    return names


PHOMEMO_RE = re.compile(r"m0\d|phomemo|mr\.in|t02", re.I)


def _list_posix() -> list[dict]:
    """macOS: paired SPP devices appear as /dev/cu.<DeviceName>.
    Linux: bind the printer first (`sudo rfcomm bind 0 <MAC> 1`) -> /dev/rfcomm0."""
    import glob

    out = []
    devices = sorted(set(glob.glob("/dev/cu.*") + glob.glob("/dev/rfcomm*")))
    for dev in devices:
        base = dev.rsplit("/", 1)[-1]
        if base.startswith("cu."):
            name = base[3:]
            if "incoming" in name.lower() or name.lower().startswith(("debug", "wlan")):
                continue
            is_bt = not name.lower().startswith(("usb", "serial"))
        else:
            name, is_bt = "", True
        phomemo = bool(PHOMEMO_RE.search(name))
        out.append({
            "device": dev, "label": f"{name} ({dev})" if name else dev, "name": name or base,
            "bluetooth": is_bt, "outgoing": is_bt, "phomemo": phomemo,
            "score": (3 if phomemo else 0) + (2 if base.startswith("rfcomm") else 0) + (1 if is_bt else 0),
        })
    return out


def list_ports() -> list[dict]:
    if sys.platform != "win32":
        out = _list_posix()
        out.sort(key=lambda d: (-d["score"], d["device"]))
        return out

    from serial.tools import list_ports as lp

    names = _bt_names()
    out = []
    for p in lp.comports():
        hwid = p.hwid or ""
        m = MAC_RE.search(hwid)
        mac = m.group(1).upper() if m else ""
        is_bt = "BTHENUM" in hwid.upper() or "bluetooth" in (p.description or "").lower()
        outgoing = is_bt and mac and mac != "0" * 12
        name = names.get(mac, "") if mac else ""
        looks_like_phomemo = bool(re.search(r"m0\d|phomemo|mr\.in|t02", name, re.I))
        score = (3 if looks_like_phomemo else 0) + (2 if outgoing else 0) + (1 if is_bt else 0)
        if is_bt and not outgoing:
            label = f"{p.device} · Bluetooth incoming (won't print)"
        else:
            desc = name or p.description or 'Serial port'
            label = desc if p.device in desc else f"{desc} ({p.device})"
        out.append({
            "device": p.device,
            "label": label,
            "name": name,
            "bluetooth": bool(is_bt),
            "outgoing": bool(outgoing),
            "phomemo": looks_like_phomemo,
            "score": score,
        })
    out.sort(key=lambda d: (-d["score"], d["device"]))
    return out


def best_port() -> str | None:
    ports = list_ports()
    good = [p for p in ports if p["score"] >= 2]
    return good[0]["device"] if good else None
