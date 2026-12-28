# Reed March campaign save

Reed March has a two-battle campaign in the fictional Reed and Hill setting. It starts with the existing 12v12 Meadow encounter. Reed victory opens the advance to Cliff Hamlet. A draw or Hill victory leads to the fallback at Reedwater Ford. The second battle adds the final entry to the campaign journal and determines the ending shown on return to the hub. Each battle starts with its authored forces and seed.

## Checkpoints

The versioned `CampaignSave` contains a run ID, monotonic revision, at most two terminal battle results, and one optional chapter attempt. The journal includes the chapter ID, battle ID and authoritative terminal outcome. The next chapter follows from the journal. Both the victory and fallback routes reuse the existing battle Worker and rulesets.

Reed March stores its checkpoint in a single IndexedDB record. Mutations validate the current save and an expected run and revision in the same read/write transaction. A chapter attempt has a unique token and a preallocated battle ID. Opening the chapter claims its ready token before the Worker starts. An interrupted battle can be started again with a fresh token. Only the current claimed attempt can save a matching terminal observation, and an identical repeated result leaves the same journal.

The campaign saves chapter results. After an interrupted battle the chapter starts again from tick zero. An incompatible or unreadable save opens the recovery view while the stored checkpoint is preserved.

## Playthrough

Open the campaign hub, start the Meadow encounter, and give the Reed wall and reserve Engage orders. The result chooses the second battlefield. Return to the hub to see the saved entry and play the second chapter. The finished hub shows both entries and the resulting ending.

L07 follow-on work includes roster continuity, a strategic map, additional campaigns and between-battle decisions.
