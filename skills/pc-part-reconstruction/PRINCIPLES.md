# Workflow principles
Check every change to the workflow against these.

1. **Fast and simple.** About 1 hour per board. Removing a step beats adding one.
2. **Checks in code, one reviewer.** Mistakes are caught by automatic checks on the built model and by one fresh reviewer at the end, never by manual steps for each part.
3. **Source it or label it.** Every number has a source, or a label of estimated or unknown. Missing evidence never blocks. A new release has up to two review rounds and ships with its known issues listed.
4. **Fixed during a job.** The workflow changes only between jobs, based on findings from real runs.
5. **Safe in parallel.** A job writes only its own folder. The shared library holds only real connector interfaces, is read-only during jobs, and changes in one step between batches.
6. **Looks real.** Each part is modelled in detail and matched to this board's photos. The library gives a connector's interface and a detailed starting shape, with no colours or finishes. The job sets its size, shape, colour and finish from what the board's photos show.
