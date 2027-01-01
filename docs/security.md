# Security

Use trusted workspaces and an operator-controlled runtime. The explicit installer uses the network for pinned software. Runtime jobs are offline. There is no shell, user script, credential, upload, recorder or playback endpoint. Child processes use a limited environment and private copies of selected media. Paths, audio and reports are untrusted data.

Each preview renders privately. A commit rechecks source hashes, renders again and compares the output hash. The plugin rechecks sources before linking the completed file under the new name. A collision refuses publication. Keep the parent directories stable throughout a job. Normal cleanup removes temporary files.

The engine runs as the current user. Filesystem checks and process limits do not provide OS isolation against a hostile concurrent writer or a compromised native binary. Use an isolated machine for untrusted decoders or shared writable storage. Review [permissions](reference/access.md). Report sensitive issues via the [organisation security policy](https://github.com/we-the-rebel-alliance/.github/blob/master/SECURITY.md).
