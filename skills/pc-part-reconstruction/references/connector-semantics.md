# Connector semantics and regression rules
A “socket” label is insufficient. Keep these independent:
- matingRole: board_header, cable_plug, receptacle, edge_card_receptacle, card_edge, cpu_socket, cpu_package, mount, unknown.
- housing.gender: describes the housing/mating face; do not infer contact sex from its appearance.
- contacts.gender: male_pin, female_contact, edge_pad, spring_contact, unknown, with evidence.
- contacts.positions vs populated: a missing/keyed position is not a contact. Record rows, columns and missing positions.
- contacts.pitch: nominal standard/profile dimensions are not exact supplier measurements.
- pin1: physical marker/orientation and the viewing direction used by the pinout diagram.
- pinout: per-position normalized function, direction relative to this part, source and electrical ratings.
- polarization: exact key, chamfer, missing pin, latch or guide geometry and its verification state.
- electrical: operating voltage, current capacity vs load demand, protocol, signal directions and mode-dependent limits.

PC fan example: motherboard CPU_FAN/CHA_FAN headers have male pins; the fan cable has female contacts in a keyed plug. The four positions are ground, fan power, tach feedback and PWM control (ASUS manual p. 17). Board FAN IN is a signal input; it is not the power-input connector role. Pin numbering in a document does not establish the physical pin-1 location in the reconstructed model. The ASUS header limit is 1 A / 12 W each. PWM/DC operating mode and the actual fan's voltage/current must be considered.

Generic 4-pin fan drawings: [Molex SD-47053-001 C4](https://www.molex.com/content/dam/molex/molex-dot-com/products/automated/en-us/salesdrawingpdf/470/47053/470535000_sd.pdf), mating series 47054, 2.54 mm pitch. This is a generic candidate, not proof that ASUS uses that supplier/variant.
[Noctua standard pin assignments](https://www.noctua.at/en/support/faqs/what-pin-configuration-do-noctua-fans-use) cover multiple voltages. Four pins therefore do not imply 12 V compatibility.

EPS CPU power and PCIe GPU power can both have eight contacts but differ in keying/function/pinout. Do not mate them by count or visual similarity. Modular PSU-side connectors require the PSU/cable vendor's exact compatibility information; motherboard-side ATX/EPS standards do not establish PSU-side wiring. [Corsair connector guide](https://www.corsair.com/us/en/explorer/diy-builder/power-supply-units/which-psu-cables-go-where/).

Regression requirements:
1. Male-to-male and female-to-female contact pairs reject when evidence is verified.
2. Equal counts with different families (EPS8 vs PCIe8) reject.
3. Four-pin 5 V versus verified 12 V rejects electrically.
4. Load current above the header limit rejects.
5. A 3-pin fan on a 4-pin header remains unknown until a supported subset/key/pin mapping is supplied; count inequality alone is not universally incompatible.
6. Unknown pin 1, pinout, gender or keying cannot produce a positive assembly verdict.
7. Contact count in the rendered mesh must match the documented populated contacts. Instanced/optimized geometry must preserve a verifiable per-contact mapping.
8. File validity, an attractive render or a supported protocol does not waive these gates.

Every modeled contact should be a named mesh with extras {interfaceId, featureType:"contact", contactPosition}. The workflow counts these meshes, compares them to documented contacts, and still requires visual/dimensional review. Tagging cannot prove the actual shape or pinout by itself.

Electrical pair checks require a sourced pinMap [{fromPosition,toPosition}] on both assets. Mapped functions must agree and signal/power directions must complement; physical pin-1 orientation is independently verified. Power interfaces also need verified operating voltage, supply current capacity and load demand. Missing ratings or mapping remain unknown.
