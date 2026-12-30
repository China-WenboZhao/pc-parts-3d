# Four ASUS reconstructions from scratch

On 2026-12-13 four authors ran in parallel on `sculpted-body`, one per part, at workflow commit `2e7ea23`. The previous `jobs/` directory was deleted before timing began. The first initialization started at 04:18:49 UTC and the last independent review accepted a model at 04:54:46 UTC. Total elapsed time was **35m 57s**.

| Part | First render | After first render to acceptance | Total | Build calls combined | Render calls combined | Review rounds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ASUS B650E MAX GAMING WIFI W | 11m 34s | 24m 23s | 35m 57s | 63.3s | 85.1s | 3 |
| ASUS ROG STRIX B850-A GAMING WIFI7 NEO | 11m 18s | 13m 55s | 25m 12s | 56.1s | 60.5s | 2 |
| ASUS M5A97 | 12m 05s | 13m 02s | 25m 08s | 34.3s | 73.7s | 2 |
| ASUS ROG Astral GeForce RTX 5090 32GB GDDR7 White OC Edition | 7m 12s | 14m 25s | 21m 36s | 13.4s | 54.9s | 2 |

Per-part elapsed time starts at that job’s initialization. It includes source gathering, authoring, review queues, corrections, and further builds and renders. Build and render times sum the CLI calls for each job, including retries. They are included in the elapsed times. Dependency installation and repository setup preceded this run.

## Verification

All 39 job source receipts match their file sizes and SHA-256 hashes. Each final model passed glTF validation and has the same SHA-256 in its build report, render index and independent review. Of 46 shared connector references, 24 remain Git LFS pointers locally. Each build reports a failed library source check.

| Part | Built / inventory | Model SHA-256 prefix | Other failed or unassessable checks | Independent review |
| --- | ---: | --- | --- | --- |
| ASUS B650E MAX GAMING WIFI W | 90 / 92 | `aea71ab959fe` | manual (not assessable), outline (fail), registration (not assessable) | [1 major, 3 minor](../../jobs/motherboard/asus-b650e-max-gaming-wifi-w/evidence/review.json) |
| ASUS ROG STRIX B850-A GAMING WIFI7 NEO | 98 / 99 | `fedbacb53f64` | manual (not assessable), registration (fail) | [3 minor](../../jobs/motherboard/asus-rog-strix-b850-a-gaming-wifi7-neo/evidence/review.json) |
| ASUS M5A97 | 67 / 67 | `2fadff11d5d7` | registration (fail) | [2 minor](../../jobs/motherboard/asus-m5a97/evidence/review.json) |
| ASUS ROG Astral GeForce RTX 5090 32GB GDDR7 White OC Edition | 13 / 13 | `f57fdc4b4021` | registration (not assessable) | [2 minor](../../jobs/gpu/asus-rog-astral-rtx5090-o32g-white/evidence/review.json) |

The third and final B650E review carried one major discrepancy. The two exposed antenna sleeves are 8.28 mm wide in the model and approximately 4.99 mm in the photograph. The B650E leaves its enclosed Wi-Fi socket and loose bundled M.2 stand unplaced. The B850-A also leaves its enclosed Wi-Fi socket unplaced. On the B650E, the outline check flags the two antenna barrels and three audio collars that protrude past the rear shield in the ASUS photos. The B850-A back photo and M5A97 oblique photo exceed the 2 px registration threshold at 2.241 px and 2.2099 px respectively.

The models, renders and build reports are generated files available in this checkout. Each job commit records the sources, specifications and review needed to rebuild its model.
