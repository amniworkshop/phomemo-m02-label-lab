# Builds a single-file LabelLab.exe in .\dist  (the family only needs that file).
#   powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
python -m pip install --quiet --upgrade -r requirements-dev.txt
python -m PyInstaller --noconfirm --clean --onefile --windowed --name LabelLab `
  --add-data "labellab/web;labellab/web" `
  --hidden-import serial.tools.list_ports `
  launcher.py
Write-Host "`nDone -> dist\LabelLab.exe" -ForegroundColor Green
