param([switch]$Recycle, [int]$Days = 3)
# Zero-byte junk left by the hook redirects (a ">" in a command or in saved text becomes an empty file
# named after the text after it): com.mojang root only, files (not folders), empty, written in the last
# $Days days. Real zero-byte files with a known extension are kept. -Recycle sends them to the Recycle Bin.
Add-Type -AssemblyName Microsoft.VisualBasic
$root = 'C:\Users\Jordan\AppData\Roaming\Minecraft Bedrock\Users\Shared\games\com.mojang'
$keepExt = @('.dat', '.mcaddon', '.json', '.txt', '.log', '.lock', '.ldb', '.mcworld', '.mcpack')
$since = (Get-Date).AddDays(-$Days)
$junk = Get-ChildItem -LiteralPath $root -File -Force | Where-Object {
    $_.Length -eq 0 -and $_.LastWriteTime -gt $since -and ($keepExt -notcontains $_.Extension.ToLower())
}
"found: $($junk.Count)"
$junk | Select-Object -First 8 | ForEach-Object { "  " + $_.Name }
if ($Recycle) {
    $n = 0
    foreach ($f in $junk) {
        try {
            [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($f.FullName, 'OnlyErrorDialogs', 'SendToRecycleBin')
            $n++
        } catch { "  failed: " + $f.Name }
    }
    "recycled: $n"
}
