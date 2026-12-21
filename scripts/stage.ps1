param([string]$Folder)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (!$Folder) {
 $NasAddress = node -p "require('./scripts/nas-host.cjs')"
 if ($LASTEXITCODE -ne 0) {throw 'Falta configurar el NAS'}
 $Folder="\\$NasAddress\Container\digital-product-studio"
}
if (!(Test-Path -LiteralPath "$Folder\keys\password")) {throw 'Falta configurar el NAS'}
$dir=Join-Path $Folder 'releases'
[void][IO.Directory]::CreateDirectory($dir)
$hash=(Get-FileHash -LiteralPath 'release/studio.tgz').Hash.ToLowerInvariant()
if (!(Test-Path -LiteralPath "$dir\$hash.tgz")) {
 Copy-Item -LiteralPath 'release/studio.tgz' -Destination "$dir\$hash.part"
 if ((Get-FileHash -LiteralPath "$dir\$hash.part").Hash -ne $hash){throw 'Copia incompleta'}
 Rename-Item -LiteralPath "$dir\$hash.part" -NewName "$hash.tgz"
}
if ((Get-FileHash -LiteralPath "$dir\$hash.tgz").Hash -ne $hash){throw 'Versión dañada'}
[IO.File]::WriteAllText("$dir\start.sh",([IO.File]::ReadAllText("$PWD\scripts\start.sh")).Replace([string][char]13,''))
[IO.File]::WriteAllText("$dir\current.new",$hash)
[IO.File]::Move("$dir\current.new","$dir\current",$true)
Write-Output "Versión $hash"
