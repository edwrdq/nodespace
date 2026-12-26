# Install nodespace on Windows, for the current user.
#   irm https://github.com/edwrdq/nodespace/releases/latest/download/install.ps1 | iex
# Settings, as environment variables:
#   NODESPACE_VERSION  a release such as v0.1.0 (default: the latest)
#   NODESPACE_DIR      where the files go (default: %LOCALAPPDATA%\nodespace), also added to your PATH
# To remove it, delete that folder and its entry in PATH.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'      # the progress bar makes old versions very slow
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $repo = 'https://github.com/edwrdq/nodespace/releases'
  $url = if ($env:NODESPACE_URL) { $env:NODESPACE_URL } elseif ($env:NODESPACE_VERSION) { "$repo/download/$env:NODESPACE_VERSION" } else { "$repo/latest/download" }
  $dir = if ($env:NODESPACE_DIR) { $env:NODESPACE_DIR } else { Join-Path $env:LOCALAPPDATA 'nodespace' }
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'nodespace needs a 64-bit Windows' }

  $file = 'nodespace-windows-x64.zip'
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('nodespace-' + [Guid]::NewGuid())
  New-Item -ItemType Directory $tmp | Out-Null
  try {
    Write-Host "Downloading $file"
    Invoke-WebRequest -UseBasicParsing "$url/$file" -OutFile "$tmp\$file"
    Invoke-WebRequest -UseBasicParsing "$url/SHA256SUMS" -OutFile "$tmp\SHA256SUMS"
    $line = Get-Content "$tmp\SHA256SUMS" | Where-Object { ($_ -split '\s+')[1] -eq $file }
    $want = if ($line) { ($line -split '\s+')[0] }
    $have = (Get-FileHash "$tmp\$file" -Algorithm SHA256).Hash
    if (-not $want -or $want -ne $have) { throw "the checksum of $file is wrong; nothing was installed" }

    Expand-Archive "$tmp\$file" "$tmp\new"
    $version = & "$tmp\new\nodespace.exe" --version
    if ($LASTEXITCODE -ne 0) { throw 'the program does not run on this system' }
    New-Item -ItemType Directory -Force $dir | Out-Null
    Copy-Item -Force "$tmp\new\nodespace.exe", "$tmp\new\engine.ws" $dir
  } finally { Remove-Item -Recurse -Force $tmp }

  # Read and write PATH unexpanded: entries such as %USERPROFILE%\bin stay as they are.
  $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
  $path = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
  if (($path -split ';') -notcontains $dir) {
    $key.SetValue('Path', (@($path.TrimEnd(';'), $dir) | Where-Object { $_ }) -join ';', 'ExpandString')
    [Environment]::SetEnvironmentVariable('NODESPACE_TMP', $null, 'User')      # tells running programs that the settings changed
  }
  $key.Close()
  if (($env:Path -split ';') -notcontains $dir) { $env:Path = "$env:Path;$dir" }
  Write-Host "Installed ${version}: $dir\nodespace.exe"
  Write-Host "Open a new terminal, then try: 'console.log(1 + 1)' | nodespace"
}
