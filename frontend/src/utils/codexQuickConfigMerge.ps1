# Merge the installer-owned keys without reserializing the user's settings.
function Merge-CodexConfig([string]$generated, [string]$existing, [string]$managedCatalogLine = '') {
    $separator = [string][char]31
    $emptyKey = [string][char]29
    $providers = 'model_providers'
    $provider = $providers + $separator + 'ritel'
    $custom = $providers + $separator + 'custom'
    $features = 'features'
    $ownedRoot = @('model_provider', 'model', 'review_model', 'model_reasoning_effort', 'service_tier', 'model_catalog_json', 'model_catalog_url')
    $ownedProvider = @('name', 'base_url', 'wire_api', 'requires_openai_auth', 'env_key', 'model_catalog_url')

    function Merge-Error([string]$reason) {
        throw "Codex config merge: $reason. Edit config.toml manually and rerun."
    }

    # Escaped keys can alias a managed name. Do not interpret them differently
    # from the Unix installer or accidentally create a second definition.
    function Read-Path([string]$text) {
        $parts = [System.Collections.Generic.List[string]]::new()
        while ($true) {
            $text = $text.TrimStart(' ', "`t")
            $match = [regex]::Match($text, '^(?:[A-Za-z0-9_-]+|"[^"\\\x00-\x1f\x7f]*"|''[^''\\\x00-\x1f\x7f]*'')')
            if (!$match.Success) { Merge-Error 'unrecognized or escaped TOML key' }
            $part = $match.Value
            if ($part[0] -eq '"' -or $part[0] -eq "'") { $part = $part.Substring(1, $part.Length - 2) }
            if ($part.Length -eq 0) { $part = $emptyKey }
            $parts.Add($part)
            $text = $text.Substring($match.Length).TrimStart(' ', "`t")
            if (!$text.StartsWith('.', [StringComparison]::Ordinal)) {
                return @{ Path = $parts -join $separator; Remaining = $text }
            }
            $text = $text.Substring(1)
        }
    }

    # Keep nested arrays, inline tables and multiline strings in one record.
    function Scan-Value([string]$text, [hashtable]$state) {
        for ($index = 0; $index -lt $text.Length; $index++) {
            $character = $text[$index]
            if ($state.Quote) {
                if ($state.Quote[0] -eq '"' -and $character -eq '\') {
                    $index++
                } elseif ($character -eq $state.Quote[0]) {
                    if ($state.Quote.Length -eq 1) {
                        $state.Quote = ''
                    } elseif ($index + 2 -lt $text.Length -and $text.Substring($index, 3) -ceq $state.Quote) {
                        $end = $index + 3
                        while ($end -lt $text.Length -and $text[$end] -eq $character) { $end++ }
                        if ($end - $index -gt 5) { Merge-Error 'invalid multiline TOML string' }
                        $index = $end - 1
                        $state.Quote = ''
                    }
                }
            } elseif ($character -eq '#') {
                break
            } elseif ($character -eq '"' -or $character -eq "'") {
                $state.Quote = [string]$character
                if ($index + 2 -lt $text.Length -and $text[$index + 1] -eq $character -and $text[$index + 2] -eq $character) {
                    $state.Quote = $text.Substring($index, 3)
                    $index += 2
                }
            } elseif ($character -eq '[') {
                $state.Brackets += ']'
            } elseif ($character -eq '{') {
                $state.Brackets += '}'
            } elseif ($character -eq ']' -or $character -eq '}') {
                $last = $state.Brackets.Length - 1
                if ($last -lt 0 -or $state.Brackets[$last] -ne $character) { Merge-Error 'unbalanced TOML value' }
                $state.Brackets = $state.Brackets.Substring(0, $last)
            }
        }
        if ($state.Quote.Length -eq 1) { Merge-Error 'unterminated TOML string' }
        return [bool]($state.Quote -or $state.Brackets)
    }

    function Read-Document([string]$text) {
        $lines = [regex]::Split($text.TrimStart([char]0xfeff), '\r?\n')
        $count = $lines.Length
        if ($count -gt 0 -and $lines[$count - 1] -ceq '') { $count-- }
        $group = ''
        for ($index = 0; $index -lt $count; $index++) {
            $line = $lines[$index]
            $trimmed = $line.Trim(' ', "`t")
            if (!$trimmed -or $trimmed.StartsWith('#', [StringComparison]::Ordinal)) {
                [pscustomobject]@{ Kind = 'raw'; Text = $line }
                continue
            }
            if ($trimmed.StartsWith('[', [StringComparison]::Ordinal)) {
                $isArray = $trimmed.StartsWith('[[', [StringComparison]::Ordinal)
                $openingLength = if ($isArray) { 2 } else { 1 }
                $terminator = if ($isArray) { ']]' } else { ']' }
                $path = Read-Path $trimmed.Substring($openingLength)
                if (!$path.Remaining.StartsWith($terminator, [StringComparison]::Ordinal) -or $path.Remaining.Substring($openingLength) -notmatch '^[ \t]*(?:#.*)?$') {
                    Merge-Error 'unrecognized TOML table'
                }
                $group = $path.Path
                [pscustomobject]@{ Kind = 'table'; Text = $line; Group = $group; IsArray = $isArray }
                continue
            }
            $path = Read-Path $trimmed
            if (!$path.Remaining.StartsWith('=', [StringComparison]::Ordinal)) { Merge-Error 'unrecognized TOML assignment' }
            $value = $path.Remaining.Substring(1).TrimStart(' ', "`t")
            if (!$value -or $value.StartsWith('#', [StringComparison]::Ordinal)) { Merge-Error 'TOML assignment has no value' }
            $state = @{ Quote = ''; Brackets = '' }
            $start = $index
            $pending = Scan-Value $value $state
            while ($pending) {
                $index++
                if ($index -ge $count) { Merge-Error 'unterminated TOML value' }
                $pending = Scan-Value $lines[$index] $state
            }
            [pscustomobject]@{ Kind = 'value'; Text = $lines[$start..$index]; Value = $value; Group = $group; Key = $path.Path }
        }
    }

    function Read-SimpleString([string]$value) {
        $match = [regex]::Match($value, '^(?:"([^"\\]*)"|''([^''\\]*)'')[ \t]*(?:#.*)?$')
        if ($match.Success) { return $match.Groups[1].Value + $match.Groups[2].Value }
        return ''
    }

    $generatedRecords = @(Read-Document $generated)
    $defaults = [System.Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
    foreach ($record in $generatedRecords) {
        if ($record.Kind -cne 'value') { continue }
        if ([Array]::IndexOf(@('', $provider, $features), $record.Group) -lt 0 -or $record.Key.Contains($separator) -or $record.Text.Count -ne 1) {
            Merge-Error 'invalid installer configuration'
        }
        $key = $record.Group + $separator + $record.Key
        if ($defaults.ContainsKey($key)) { Merge-Error 'duplicate installer key' }
        $defaults.Add($key, $record)
    }
    if (!$defaults.ContainsKey($separator + 'model_provider') -or !$defaults.ContainsKey($provider + $separator + 'base_url')) {
        Merge-Error 'installer configuration is empty or incomplete'
    }
    if (!$existing) { return $generated }

    $records = @(Read-Document $existing)
    $realTables = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    $existingKeys = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    $changes = @{}
    $headers = $false
    $activeProvider = ''
    $customBase = ''
    $customWire = ''
    $persistentIndex = $null
    $customHttps = $false
    $legacyWebSocket = 'responses_websockets_v2'
    $enableWebSocket = $defaults.ContainsKey($provider + $separator + 'supports_websockets') -and
        $defaults[$provider + $separator + 'supports_websockets'].Value -cmatch '^true[ \t]*(?:#.*)?$'

    for ($index = 0; $index -lt $records.Count; $index++) {
        $record = $records[$index]
        if ($record.Kind -ceq 'table') {
            $parts = $record.Group.Split([char]31)
            if ($defaults.ContainsKey($separator + $parts[0])) { Merge-Error 'root table overlaps an installer key' }
            if ([Array]::IndexOf(@($provider, $providers, $features), $record.Group) -ge 0) {
                if ($record.IsArray -or !$realTables.Add($record.Group)) { Merge-Error 'overlapping provider or feature table' }
            }
            if ($record.Group.StartsWith($provider + $separator, [StringComparison]::Ordinal)) {
                if ($parts[2].Equals('http_headers', [StringComparison]::Ordinal)) {
                    if ($record.IsArray -and $parts.Length -eq 3) { Merge-Error 'ritel headers must be a TOML map' }
                    $headers = $true
                } elseif ($defaults.ContainsKey($provider + $separator + $parts[2])) {
                    Merge-Error 'ritel subtable overlaps an installer key'
                }
            }
            if ($parts[0].Equals($features, [StringComparison]::Ordinal) -and $parts.Length -gt 1 -and ($defaults.ContainsKey($features + $separator + $parts[1]) -or ($enableWebSocket -and $parts[1].Equals($legacyWebSocket, [StringComparison]::Ordinal)))) {
                Merge-Error 'feature table overlaps an installer key'
            }
            continue
        }
        if ($record.Kind -cne 'value') { continue }
        $key = $record.Group + $separator + $record.Key
        $parts = $record.Key.Split([char]31)
        $replace = $false
        $tracked = $defaults.ContainsKey($key)
        if ($record.Group.Length -eq 0) {
            if ([Array]::IndexOf(@($providers, $features), $parts[0]) -ge 0) { Merge-Error 'inline or dotted provider or feature declaration overlaps the installer' }
            if ($parts.Length -gt 1 -and $defaults.ContainsKey($separator + $parts[0])) { Merge-Error 'dotted root key overlaps the installer' }
            $replace = $tracked -and [Array]::IndexOf($ownedRoot, $record.Key) -ge 0
            if (!$tracked -and $record.Key -ceq 'model_reasoning_effort' -and $record.Text.Count -eq 1 -and (Read-SimpleString $record.Value) -ceq 'persistent') {
                $persistentIndex = $index
            }
            if ($managedCatalogLine -and !$tracked -and
                $record.Key.Equals('model_catalog_json', [StringComparison]::Ordinal) -and
                $record.Text.Count -eq 1 -and $record.Text[0].Equals($managedCatalogLine, [StringComparison]::Ordinal)) {
                $tracked = $true
                $changes[$index] = ''
            }
            if ($record.Key.Equals('model_provider', [StringComparison]::Ordinal)) { $activeProvider = Read-SimpleString $record.Value }
        } elseif ($record.Group.Equals($providers, [StringComparison]::Ordinal) -and $parts[0].Equals('ritel', [StringComparison]::Ordinal)) {
            Merge-Error 'inline or dotted ritel provider overlaps the installer'
        } elseif ($record.Group.Equals($provider, [StringComparison]::Ordinal)) {
            if ($parts[0].Equals('http_headers', [StringComparison]::Ordinal)) {
                $headers = $true
            } elseif ($parts.Length -gt 1 -and $defaults.ContainsKey($provider + $separator + $parts[0])) {
                Merge-Error 'dotted ritel provider key overlaps the installer'
            }
            if ($record.Key.Equals('supports_websockets', [StringComparison]::Ordinal) -and $record.Value -cnotmatch '^(?:true|false)[ \t]*(?:#.*)?$') {
                Merge-Error 'ritel supports_websockets must be a TOML boolean'
            }
            $replace = $tracked -and [Array]::IndexOf($ownedProvider, $record.Key) -ge 0
            # Local and disabled catalog modes omit the URL. Drop the old provider endpoint.
            if (!$tracked -and $record.Key.Equals('model_catalog_url', [StringComparison]::Ordinal)) {
                $tracked = $true
                $changes[$index] = ''
            }
        } elseif ($record.Group.Equals($custom, [StringComparison]::Ordinal) -and $parts.Length -eq 1) {
            switch -CaseSensitive ($record.Key) {
                'base_url' { $customBase = Read-SimpleString $record.Value }
                'wire_api' { $customWire = Read-SimpleString $record.Value }
                'supports_websockets' { $customHttps = $record.Value -cmatch '^false[ \t]*(?:#.*)?$' }
            }
        } elseif ($record.Group.Equals($features, [StringComparison]::Ordinal)) {
            if ($parts.Length -gt 1 -and ($defaults.ContainsKey($features + $separator + $parts[0]) -or ($enableWebSocket -and $parts[0].Equals($legacyWebSocket, [StringComparison]::Ordinal)))) {
                Merge-Error 'dotted feature key overlaps the installer'
            }
            if ($enableWebSocket -and $record.Key.Equals($legacyWebSocket, [StringComparison]::Ordinal)) {
                $tracked = $true
                $changes[$index] = ''
            }
        }
        if ($tracked -and !$existingKeys.Add($key)) { Merge-Error 'duplicate managed TOML key' }
        if ($replace) { $changes[$index] = [string]$defaults[$key].Text[0] }
    }

    if ($activeProvider -ceq 'ritel' -and $null -ne $persistentIndex) { $changes[$persistentIndex] = '' }
    $generatedBase = Read-SimpleString $defaults[$provider + $separator + 'base_url'].Value
    $inheritHttps = $activeProvider.Equals('custom', [StringComparison]::Ordinal) -and $customHttps -and $customWire.Equals('responses', [StringComparison]::Ordinal) -and
        $customBase -and $customBase.TrimEnd('/').Equals($generatedBase.TrimEnd('/'), [StringComparison]::Ordinal)
    $result = [System.Collections.Generic.List[string]]::new()

    function Add-Missing([string]$group) {
        foreach ($record in $generatedRecords) {
            if ($record.Kind -cne 'value' -or !$record.Group.Equals($group, [StringComparison]::Ordinal)) { continue }
            if ($existingKeys.Contains($group + $separator + $record.Key)) { continue }
            if ($group.Equals($provider, [StringComparison]::Ordinal)) {
                if ($record.Key.Equals('http_headers', [StringComparison]::Ordinal) -and $headers) { continue }
                if ($record.Key.Equals('supports_websockets', [StringComparison]::Ordinal) -and $inheritHttps) {
                    $result.Add('supports_websockets = false')
                    continue
                }
            }
            $result.Add([string]$record.Text[0])
        }
    }

    $group = ''
    for ($index = 0; $index -lt $records.Count; $index++) {
        $record = $records[$index]
        if ($record.Kind -ceq 'table') {
            Add-Missing $group
            $group = $record.Group
        }
        if ($changes.ContainsKey($index)) {
            if ($changes[$index]) { $result.Add($changes[$index]) }
        } else {
            foreach ($line in $record.Text) { $result.Add($line) }
        }
    }
    Add-Missing $group
    if (!$realTables.Contains($provider)) {
        $result.Add('')
        $result.Add('[model_providers.ritel]')
        Add-Missing $provider
    }
    if (!$realTables.Contains($features) -and $defaults.ContainsKey($features + $separator + 'goals')) {
        $result.Add('')
        $result.Add('[features]')
        Add-Missing $features
    }
    $newline = if ($existing.Contains("`r`n")) { "`r`n" } else { "`n" }
    return ($result -join $newline) + $newline
}
