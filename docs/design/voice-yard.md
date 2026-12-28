# Voice Yard

Voice Yard is the first delayed-order drill under `l06-voice-orders-v1`. Each side has one commander in an owned singleton group. Orders to that group use the usual next-tick scheduler. Its position and facing determine whether the rest of the side can receive voiced orders. The Reed side starts facing a three-warrior line 11 m away, with a second friendly group available to test the command channel. Change the yard conditions to compare the same opening in clear weather, heavy rain or across a solid screen.

## Order delivery

A remote order uses the existing command ID, target group and group revision. Acceptance reserves the next simulation tick for speech to begin. The recipient keeps its installed order while the commander speaks. At the start of speech the engine binds one conscious receiver, preferring the group's current leader. One commander can speak to one group at a time. A valid replacement for that recipient supersedes the older attempt. A separate local cancellation can stop the attempt without issuing Hold to the recipient.

Speech takes 30 fixed ticks. Provisional intelligibility uses a 14 m base range, the commander's facing, a mouth-to-ear obstacle and terrain ray, and public rain. The entire utterance must reach the same receiver. An attempt can sound intelligible or unintelligible at different times during movement. Changes in intelligibility affect the result only when the clock advances and the utterance finishes. The engine resolves casualties and stale memberships before completing delivery. When the delivery succeeds, the new order is installed and the recipient can first move on the next tick.

Only the issuing faction sees its commander and a bounded delivery history. The battle continues using ordinary visual contacts for opposing warriors. The drill uses a human-controlled command path with synchronized fixed ticks. Orders originating from AI are subject to the same authority and timing rules.

The first drill keeps its initial groups fixed for command purposes. Later L06 work covers regroup delivery, command succession, CPU positioning and scheduling, and messengers with physical travel and interception.
