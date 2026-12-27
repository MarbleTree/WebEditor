# WE-M1.5-A-R1 — bounded snapshot retention evidence

Produced by `node tools/measure-m1-5-snapshot-retention.mjs` against the built engine bundle.

| Field | Value |
| --- | --- |
| Run (UTC) | 2026-12-27T17:35:42.525Z |
| Node | v26.14.0 |
| Platform | win32 x64 |
| Bundle bytes | 421282 |
| Bundle SHA-256 | `c094e73621b6c5a72a04726805cd91831e51d3c0c7ec4cb9981196d407e107d1` |

Allowances under which the run was taken: 50 groups / 32 768 nodes / 8 MiB payload by default, 200 groups / 131 072 nodes / 32 MiB payload at the ceiling. Charging rule: a snapshot is charged once when a retained group or an open group refers to it, including the snapshot the session currently holds when the newest group names it; a document with no retained reference is not charged at all.

## Document shapes

| Shape | Canonical bytes | Structural nodes |
| --- | ---: | ---: |
| 30 000 sparse prose | 41926 | 336 |
| 30 000 formatted prose | 69155 | 1388 |
| 60 000 sparse prose | 83843 | 670 |
| 60 000 formatted prose | 137852 | 2765 |

## Scenarios

### 30 000 sparse prose — default allowances, one undo group per transaction

| Measure | Value |
| --- | ---: |
| undo groups | 50 |
| entries | 50 |
| unique snapshots | 51 |
| retained nodes | 17136 |
| retained payload | 2139501 bytes |
| payload / document | 51.03 x |
| nodes / document | 51.00 x |
| retired groups | 0 |
| truncated | false |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| allowance headroom | 6249107 bytes of the 8 MiB budget |
| undo restores byte-exact | true |
| redo restores byte-exact | true |
| undo of a 50-group chain | 50 further undos, then no-entry |

### 30 000 formatted prose — default allowances, one undo group per transaction

| Measure | Value |
| --- | ---: |
| undo groups | 22 |
| entries | 22 |
| unique snapshots | 23 |
| retained nodes | 31924 |
| retained payload | 1591462 bytes |
| payload / document | 23.01 x |
| nodes / document | 23.00 x |
| retired groups | 28 |
| truncated | true |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| allowance headroom | 6797146 bytes of the 8 MiB budget |
| undo restores byte-exact | true |
| redo restores byte-exact | true |
| undo of a 50-group chain | 22 further undos, then no-entry |

### 60 000 sparse prose — default allowances, one undo group per transaction

| Measure | Value |
| --- | ---: |
| undo groups | 47 |
| entries | 47 |
| unique snapshots | 48 |
| retained nodes | 32160 |
| retained payload | 4025736 bytes |
| payload / document | 48.02 x |
| nodes / document | 48.00 x |
| retired groups | 3 |
| truncated | true |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| allowance headroom | 4362872 bytes of the 8 MiB budget |
| undo restores byte-exact | true |
| redo restores byte-exact | true |
| undo of a 50-group chain | 47 further undos, then no-entry |

### 60 000 formatted prose — default allowances, one undo group per transaction

| Measure | Value |
| --- | ---: |
| undo groups | 10 |
| entries | 10 |
| unique snapshots | 11 |
| retained nodes | 30415 |
| retained payload | 1516867 bytes |
| payload / document | 11.00 x |
| nodes / document | 11.00 x |
| retired groups | 40 |
| truncated | true |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| allowance headroom | 6871741 bytes of the 8 MiB budget |
| undo restores byte-exact | true |
| redo restores byte-exact | true |
| undo of a 50-group chain | 10 further undos, then no-entry |

### 30 000 sparse prose — the same workload coalesced into one typing group

| Measure | Value |
| --- | ---: |
| undo groups | 1 |
| entries | 50 |
| unique snapshots | 2 |
| retained payload | 83902 bytes |
| payload / document | 2.00 x |
| retired groups | 0 |
| truncated | false |
| group length bound | 50 entries in one boundary |

### 30 000 formatted prose — the same workload coalesced into one typing group

| Measure | Value |
| --- | ---: |
| undo groups | 1 |
| entries | 50 |
| unique snapshots | 2 |
| retained payload | 138360 bytes |
| payload / document | 2.00 x |
| retired groups | 0 |
| truncated | false |
| group length bound | 50 entries in one boundary |

### 60 000 sparse prose — the same workload coalesced into one typing group

| Measure | Value |
| --- | ---: |
| undo groups | 1 |
| entries | 50 |
| unique snapshots | 2 |
| retained payload | 167736 bytes |
| payload / document | 2.00 x |
| retired groups | 0 |
| truncated | false |
| group length bound | 50 entries in one boundary |

### 60 000 formatted prose — the same workload coalesced into one typing group

| Measure | Value |
| --- | ---: |
| undo groups | 1 |
| entries | 50 |
| unique snapshots | 2 |
| retained payload | 275754 bytes |
| payload / document | 2.00 x |
| retired groups | 0 |
| truncated | false |
| group length bound | 50 entries in one boundary |

### 30 000 sparse prose — 10 undo and 10 redo steps over a 20-group chain

| Measure | Value |
| --- | ---: |
| restorations | 20 of 20 attempted |
| elapsed | 100.0 ms (evidence only, no threshold) |
| charge before | 21 snapshots, 880656 bytes |
| charge after | 21 snapshots, 880656 bytes |
| charge unchanged | true |
| activation sequence | 41 history operations since activation |

### 30 000 formatted prose — 10 undo and 10 redo steps over a 20-group chain

| Measure | Value |
| --- | ---: |
| restorations | 20 of 20 attempted |
| elapsed | 222.9 ms (evidence only, no threshold) |
| charge before | 21 snapshots, 1452465 bytes |
| charge after | 21 snapshots, 1452465 bytes |
| charge unchanged | true |
| activation sequence | 41 history operations since activation |

### 60 000 sparse prose — 10 undo and 10 redo steps over a 20-group chain

| Measure | Value |
| --- | ---: |
| restorations | 20 of 20 attempted |
| elapsed | 206.6 ms (evidence only, no threshold) |
| charge before | 21 snapshots, 1760913 bytes |
| charge after | 21 snapshots, 1760913 bytes |
| charge unchanged | true |
| activation sequence | 41 history operations since activation |

### 60 000 formatted prose — 10 undo and 10 redo steps over a 20-group chain

| Measure | Value |
| --- | ---: |
| restorations | 20 of 20 attempted |
| elapsed | 458.2 ms (evidence only, no threshold) |
| charge before | 11 snapshots, 1516537 bytes |
| charge after | 11 snapshots, 1516537 bytes |
| charge unchanged | true |
| activation sequence | 41 history operations since activation |

### 30 000 sparse prose — eviction against a node allowance of six documents

| Measure | Value |
| --- | ---: |
| undo groups kept | 5 |
| retired groups | 45 |
| truncated | true |
| records that truncated | 45 of 50 |
| oversized entries | 0 |
| forward edits all applied | true |
| undo still available | restored |

### 30 000 formatted prose — eviction against a node allowance of six documents

| Measure | Value |
| --- | ---: |
| undo groups kept | 5 |
| retired groups | 45 |
| truncated | true |
| records that truncated | 45 of 50 |
| oversized entries | 0 |
| forward edits all applied | true |
| undo still available | restored |

### 60 000 sparse prose — eviction against a node allowance of six documents

| Measure | Value |
| --- | ---: |
| undo groups kept | 5 |
| retired groups | 45 |
| truncated | true |
| records that truncated | 45 of 50 |
| oversized entries | 0 |
| forward edits all applied | true |
| undo still available | restored |

### 60 000 formatted prose — eviction against a node allowance of six documents

| Measure | Value |
| --- | ---: |
| undo groups kept | 5 |
| retired groups | 45 |
| truncated | true |
| records that truncated | 45 of 50 |
| oversized entries | 0 |
| forward edits all applied | true |
| undo still available | restored |

### 30 000 sparse prose — heap corroboration over 50 published snapshots

| Measure | Value |
| --- | ---: |
| heapUsed delta | 46628880 bytes over 50 published snapshots plus their history records |

### 30 000 formatted prose — heap corroboration over 50 published snapshots

| Measure | Value |
| --- | ---: |
| heapUsed delta | 54872856 bytes over 50 published snapshots plus their history records |

### 60 000 sparse prose — heap corroboration over 50 published snapshots

| Measure | Value |
| --- | ---: |
| heapUsed delta | 89479992 bytes over 50 published snapshots plus their history records |

### 60 000 formatted prose — heap corroboration over 50 published snapshots

| Measure | Value |
| --- | ---: |
| heapUsed delta | 51420392 bytes over 50 published snapshots plus their history records |

## Limitations these rows do not remove

- every figure is the history layer's own published accounting, not a measurement of the JavaScript heap
- the retained payload is the canonical text length of each unique snapshot, not the engine's internal object graph
- no row is a phase decomposition of another row
- heap deltas are corroboration only and no row is compared against a machine-dependent threshold
- TD-73 (a whole new snapshot per transaction) is not resolved by this run

