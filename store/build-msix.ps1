# Builds the Microsoft Store package: a self-contained win-x64 publish (a Store install can't ask for the .NET
# runtime), logos from the SVG icon masters, then an unsigned .msix in store-out\. The Store signs it on upload.
#   -Source DIR   build another checkout (for a submission, the public tree), with this packaging.
# Needs the Windows SDK (makeappx, makepri), Microsoft Edge and ffmpeg.
param([string]$Source = (Join-Path $PSScriptRoot '..'))
$ErrorActionPreference = 'Stop'
$Source = (Resolve-Path $Source).Path
$version = (Get-Content (Join-Path $Source 'VERSION') -Raw).Trim()
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "VERSION must be major.minor.patch, got '$version'" }

$out = Join-Path $PSScriptRoot '..\store-out'
New-Item -ItemType Directory -Force $out | Out-Null
$out = (Resolve-Path $out).Path
$layout = Join-Path $out 'layout'
$work = Join-Path $out 'work'
foreach ($d in $layout, $work) { if (Test-Path $d) { Remove-Item $d -Recurse -Force }; New-Item -ItemType Directory $d | Out-Null }

dotnet publish (Join-Path $Source 'ScreenShepherd.csproj') -c Release -r win-x64 --self-contained true -o $layout -m:2 -nologo -v q
if ($LASTEXITCODE -ne 0) { throw 'Publish failed.' }
Copy-Item (Join-Path $Source 'LICENSE'), (Join-Path $Source 'THIRD-PARTY-NOTICES.md') -Destination $layout
Copy-Item (Join-Path $Source 'licenses') -Destination $layout -Recurse

$sdk = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\makeappx.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
if (-not $sdk) { throw 'Windows SDK (makeappx) not found.' }
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw 'Microsoft Edge not found.' }

# Logos. The SVG masters are 256 px; render each once, then downscale.
function Render([string]$svg, [string]$png) {
    $page = Join-Path $work ([IO.Path]::GetFileNameWithoutExtension($png) + '.html')
    $markup = Get-Content (Join-Path $Source "assets\icon\$svg") -Raw
    $markup = $markup -replace 'width="256" height="256"', 'width="620" height="620"'
    Set-Content $page "<!doctype html><html><body style='margin:0;background:transparent'>$markup</body></html>" -Encoding utf8
    $edgeArgs = '--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000',
        "--user-data-dir=`"$work\edge`"", '--window-size=620,620', "--screenshot=`"$png`"", ([Uri]$page).AbsoluteUri
    $p = Start-Process $edge -ArgumentList $edgeArgs -PassThru -WindowStyle Hidden
    if (-not $p.WaitForExit(30000)) { $p.Kill(); throw "Render timed out: $svg" }
    if (-not (Test-Path $png)) { throw "Render failed: $svg" }
}
Render 'screenshepherd.svg' "$work\large.png"
Render 'screenshepherd-small.svg' "$work\small.png"

$assets = Join-Path $layout 'Assets'
New-Item -ItemType Directory $assets | Out-Null
# name, canvas px, icon px (smaller than the canvas = transparent padding)
function Logo([string]$name, [int]$canvas, [int]$icon) {
    $master = if ($icon -le 24) { "$work\small.png" } else { "$work\large.png" }
    ffmpeg -v error -y -i $master -vf "scale=${icon}:${icon}:flags=lanczos,format=rgba,pad=${canvas}:${canvas}:(ow-iw)/2:(oh-ih)/2:color=black@0" -pix_fmt rgba (Join-Path $assets $name)
    if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed: $name" }
}
foreach ($scale in 100, 200, 400) {
    $f = $scale / 100
    Logo "StoreLogo.scale-$scale.png" (50 * $f) (50 * $f)
    Logo "Square44x44Logo.scale-$scale.png" (44 * $f) (44 * $f)
    Logo "Square150x150Logo.scale-$scale.png" (150 * $f) (96 * $f)
}
# Taskbar and Start list sizes, with and without Windows' backing plate.
foreach ($size in 16, 24, 32, 48, 256) {
    Logo "Square44x44Logo.targetsize-$size.png" $size $size
    Logo "Square44x44Logo.targetsize-${size}_altform-unplated.png" $size $size
}

$manifest = (Get-Content (Join-Path $PSScriptRoot 'AppxManifest.xml') -Raw).Replace('__VERSION__', "$version.0")
Set-Content (Join-Path $layout 'AppxManifest.xml') $manifest -Encoding utf8

# resources.pri lets Windows pick the scaled and target-size logos.
$makepri = Join-Path $sdk.DirectoryName 'makepri.exe'
& $makepri createconfig /cf "$work\priconfig.xml" /dq en-US /pv 10.0.0 /o | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'makepri createconfig failed.' }
# One resources.pri with everything: drop the split into per-language and per-scale packages.
[xml]$config = Get-Content "$work\priconfig.xml"
$split = $config.resources.packaging
if ($split) { [void]$config.resources.RemoveChild($split) }
$config.Save("$work\priconfig.xml")
& $makepri new /pr $layout /cf "$work\priconfig.xml" /mn (Join-Path $layout 'AppxManifest.xml') /of (Join-Path $layout 'resources.pri') /o | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'makepri new failed.' }

$msix = Join-Path $out "ScreenShepherd-$version.0-x64.msix"
& $sdk.FullName pack /d $layout /p $msix /o | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'makeappx pack failed (run it again without Out-Null for the reason).' }
Write-Host ("{0}  {1:N1} MB" -f $msix, ((Get-Item $msix).Length / 1MB)) -ForegroundColor Green
Write-Host "SHA-256 $((Get-FileHash $msix -Algorithm SHA256).Hash.ToLowerInvariant())"
