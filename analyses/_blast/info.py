# SPDX-License-Identifier: AGPL-3.0-or-later
"""Fixed phrases of the BLAST screens that the terminal and the web app both show.

They are engine constants so that the web app reads them (bridge `blast_options`) instead of typing them: the
privacy notice of a remote search, the question before a search is collected by its request ID, the limitation of
every stored run and the notes of the result views.
"""

# Printed before a remote search is submitted (ui/blast_menu.py [1]).
REMOTE_PRIVACY_NOTICE = (
    "The query sequence will be sent to NCBI (blast.ncbi.nlm.nih.gov) "
    "and processed on NCBI servers. Do not submit confidential or "
    "unpublished sequences unless this is acceptable."
)

# The confirmation question of a remote search.
REMOTE_CONFIRM_QUESTION = "Send this query to NCBI?"

# Printed before a search is resumed by its request ID (ui/blast_menu.py [2]); the question names the RID.
RESUME_NOTICE = (
    "Enter the request ID (RID) of a search submitted earlier. Only "
    "the RID is sent to NCBI; the query sequence is not transmitted "
    "again. NCBI keeps a request ID for a limited time, so an older "
    "one may have expired."
)
RESUME_QUESTION = "Contact NCBI for request {rid}?"

# Stored with every run in the pipeline (synapse_gen/app.py store_blast_run).
BLAST_LIMITATION = (
    "BLAST hits show sequence similarity; they do "
    "not prove function, orthology or identity."
)

# The note of the hit detail and evidence screens when a run has no hits (ui/blast_menu.py).
NO_HITS_AVAILABLE = "No BLAST hits available."

NO_HITS_NOTE = (
    "No hits were returned. This is a valid BLAST result; it does not "
    "indicate that the query is biologically irrelevant."
)
COMPARE_NEEDS_SECOND_RUN = "A second BLAST run is required. Run another search first."
NO_TAXONOMY_NOTE = "No taxonomy labels were available from this result set."
INFERRED_TAXONOMY_QUALIFIER = "(not an authoritative taxonomy assignment)"
INFERRED_TAXONOMY_NOTE = (
    "Some organism names were inferred conservatively "
    "from BLAST hit definitions because explicit taxonomy "
    "fields were not present in the returned result."
)
