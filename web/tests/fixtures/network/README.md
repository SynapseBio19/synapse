# Recorded network responses

Responses of the literature providers and of NCBI BLAST, recorded once, so that no test contacts a live service. Two
stand-ins serve them: `web/engine/tests/recorded_open_request.py` (Python, an `open_request` for
`install_transport(serve_recorded("literature"), {})`) and `web/tests/e2e/net-standins.ts` (Node HTTP servers,
`startStandins()`; `standinEndpoints()` is the test map a test build is given, see `playwright.config.ts`).
The files are stored byte for byte (`-text` in `.gitattributes`) apart from the two edits listed under "Edits".

## What was recorded

- Date: 2026-12-07. Query: `pUC19 cloning vector`, `max_results` 5, no date filter.
- Literature (source: a live recording by `record.py`; the existing Python tests hold only small hand-made
  payloads, not full provider responses, so they were not reused): PubMed (`esearch.fcgi` JSON, `efetch.fcgi`
  XML), Europe PMC (`search` JSON), OpenAlex (`works` JSON), Crossref (`works` JSON). Each request is the exact one
  the engine sends (`analyses/_literature/providers.py` run through the transport hook), keyed in
  `recording.json` as `GET <full URL>`.
- BLAST (NCBI): one live submission, 60 bp of the pUC19 lacZ-alpha region (positions 201-260 of
  `data/examples/pUC19.fasta`), `blastn` against `refseq_genomic`, `HITLIST_SIZE` 5. Recorded live: the submit
  answer (`blast/put.txt`, request ID `HDHFY8D5014`, `RTOE = 67`) and a WAITING status page (`blast/waiting.txt`).
  The search did not reach READY within the 15-minute polling ceiling (polled once a minute, about 15 polls, all
  WAITING) and was not resubmitted. Therefore:
  - `blast/result.xml` is **not** a real NCBI answer: it is the engine self-test's sample XML
    (`SAMPLE_XML` in `analyses/_blast/selftest.py`), byte for byte, as the spike did. Its query and hit do not
    belong to the recorded sequence.
  - `blast/ready.txt` is **derived**: the recorded WAITING page with its status line changed to `Status=READY`
    plus `ThereAreHits=yes`. The rest of the page is NCBI's.
  `recording.json` says so (`blast.ready: false`, `ready_derived_from_waiting`, `xml_source`).

## How the stand-ins answer

- Literature: the recording of the same method and URL; otherwise the recording of the same provider endpoint
  (host and path), so another query or result count still receives the recorded articles; otherwise 404.
- BLAST (`.../Blast.cgi`): `POST CMD=Put` returns the submit page whatever the form fields; `GET CMD=Get` with
  `FORMAT_OBJECT=SearchInfo` returns the WAITING page for the first `waitingPolls` requests (default 1) and the
  READY page afterwards; `FORMAT_TYPE=XML` returns the XML. Any other request ID gets `Status=UNKNOWN` (hand-written,
  the answer NCBI gives for an expired ID); anything else answers 400. The NCBI stand-in counts its calls
  (`ncbiCalls()`, `RecordedRequests.calls`/`count()`); the Python one counts per command.
- The Node stand-ins listen on fixed ports (literature 4391, NCBI 4392) because a test build bakes their URLs into
  the page at build time; a test that only needs the servers can pass `literaturePort: 0, ncbiPort: 0`.

## Edits to the recorded bytes

1. One third-party author e-mail address inside an Europe PMC affiliation string is replaced by `[address removed]`.
2. In the NCBI pages (`blast/put.txt`, `blast/waiting.txt`, `blast/ready.txt`; the XML is untouched) the anonymous
   session number after `MYNCBI_USER` / `MYNCBI%5FUSER%3D` is zeroed (in `put.txt` and `waiting.txt`), and the values of
   the meta tags `ncbi_sessionid` and `ncbi_phid` are replaced by zeros of the same length (in `put.txt`). Nothing else
   changes.
`record.py` performs all of them (`scrub`) so a re-recording gets the same treatment.

## Checks

`web/engine/tests/test_recorded_responses.py` parses every recording with the engine and checks the files for e-mail
addresses and session ids; `web/tests/unit/netStandins.test.ts` checks the Node stand-ins. `npm run test:build`
(`web/tests/build/productionBuild.test.ts`, run in CI after the unit tests) builds the site and checks that a
production build carries no test-map handling.

## How to re-record

Never from a test or CI. By hand, with the project interpreter, from the repository root:

    .venv/Scripts/python.exe web/tests/fixtures/network/record.py            # literature and one BLAST search
    .venv/Scripts/python.exe web/tests/fixtures/network/record.py --no-blast # literature only (keeps blast/ as is)

Every network call has a 30-second timeout and the run stops after 20 minutes; BLAST is polled once a minute for at
most 15 minutes (NCBI asks for no more). The recorder identifies itself only with the engine's default names (the
`Synapse` tool name and the engine's literature user agent); it sends no e-mail address or API key and removes the
`SYNAPSE_*_EMAIL` and `SYNAPSE_NCBI_API_KEY` variables from its environment. If NCBI answers READY in time, the real
result XML is recorded and the fallback is not used. `--no-blast` keeps the existing `blast` entry of `recording.json`.
