Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root '.live2d\reconstructed\08_SLEEVES.png'
$target = Join-Path $root '.live2d\reconstructed\08_SLEEVES_clean.png'

$input = [System.Drawing.Bitmap]::FromFile($source)
$output = New-Object System.Drawing.Bitmap($input.Width, $input.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)

for ($y = 0; $y -lt $input.Height; $y++) {
  for ($x = 0; $x -lt $input.Width; $x++) {
    $pixel = $input.GetPixel($x, $y)
    if ($pixel.A -le 2) {
      $output.SetPixel($x, $y, [System.Drawing.Color]::FromArgb(0, $pixel.R, $pixel.G, $pixel.B))
    } else {
      $output.SetPixel($x, $y, $pixel)
    }
  }
}

$output.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
$output.Dispose()
$input.Dispose()
Write-Output $target
