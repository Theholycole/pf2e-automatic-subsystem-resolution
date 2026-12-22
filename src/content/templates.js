import { entry, approaches } from "./entries.js";

// Facts are GM-only. A false lead is never appended to the public introduction.
function npc(place, id, name, themes, read, choices, creative, fail, truth, rumor, reward) {
    const node = entry("npc", place, id, name, themes, read, choices, creative, fail, reward);
    return { ...node, reveal: reward,
        discover: approaches([["perception", "Watch for a change in expression"], ["society", "Read the social cues"], [choices.find(([stat]) => !["perception", "society"].includes(stat))[0], "Probe a shared interest"]]),
        facts: [
            { category: "skill", text: "The strongest opening is " + choices[0][0] + ".", falseText: "Try " + choices[2][0] + " first." },
            { category: "bias", text: truth, falseText: rumor }
        ]
    };
}

export const contacts = [
    npc("urban", "broker", "Vessa, broker of lost goods", "trade",
        "Vessa labels every key with the street where it was found.",
        [["crafting", "Match a key to its maker"], ["society", "Trace a vanished address"], ["diplomacy", "Negotiate visiting hours"]],
        "Return something lost.", "Vessa closes a drawer.", "She values restitution.", "She collects keys for their metal.", "Vessa offers access to a locked shop."),
    npc("wilderness", "warden", "Nilo, keeper of the ford", "animals",
        "Nilo counts tracks on both banks before letting a cart through.",
        [["survival", "Match the tracks across the ford"], ["nature", "Explain a migration"], ["performance", "Demonstrate a quiet crossing"]],
        "Volunteer for watch duty.", "Nilo starts the count again.", "He fears splitting a herd.", "He wants to collect a toll.", "Nilo offers a guide through the shallows."),
    npc("underground", "listener", "Meret, tunnel listener", "sound",
        "Meret holds a copper cup against the stone and raises a finger for silence.",
        [["performance", "Match the pitch of the stone"], ["crafting", "Improve the listening cup"], ["diplomacy", "Ask for a quiet audience"]],
        "Share a sample from a distant tunnel.", "Meret puts the cup away.", "She wants an apprentice.", "She jealously guards her trade.", "Meret offers a warning about unstable ground."),
    npc("dungeon", "retired", "Oss, retired turnkey", "locks",
        "Oss keeps a ledger of doors that should never open.",
        [["thievery", "Identify a counterfeit key"], ["religion", "Discuss an oath of custody"], ["deception", "Claim an inspection privilege"]],
        "Bring news of a former prisoner.", "Oss strikes a name from the visitors’ list.", "Oss regrets one unjust sentence.", "Oss wants the cells filled.", "Oss offers the location of an unguarded door."),
    npc("sea", "pilot", "Tavi, reef pilot", "ship",
        "Tavi folds each rejected chart into a tiny boat.",
        [["nature", "Predict the turning tide"], ["survival", "Correct a bearing"], ["diplomacy", "Mediate a salvage claim"]],
        "Recover a lost marker buoy.", "Another paper boat joins the fleet.", "Tavi protects the reef.", "Tavi wants a deeper shipping lane.", "Tavi offers safe passage at low tide."),
    npc("court", "tailor", "Pell, tailor to the regent", "etiquette",
        "Pell pins a mourning veil to a brilliant yellow coat.",
        [["society", "Recognize the colors of a truce"], ["crafting", "Suggest a reversible lining"], ["performance", "Model a ceremonial bow"]],
        "Introduce two feuding clients.", "Pell sends for a different fitting model.", "Pell hopes for reconciliation.", "Pell profits from the feud.", "Pell offers a private fitting with a minister."),
    npc("haunted", "guest", "Ada, the guest who stayed", "spirits",
        "Ada signs the guest book each evening with yesterday’s date.",
        [["occultism", "Trace a repeating evening"], ["religion", "Offer a farewell rite"], ["deception", "Pose as the night clerk"]],
        "Find a letter addressed to Ada.", "Ada turns back a page.", "She is waiting for a reply.", "She wants to own the inn.", "Ada shares the last guest’s true name.")
];

function source(place, ...args) {
    return { ...entry("source", place, ...args), reveal: args.at(-1) };
}
export const sources = [
    source("urban", "tax", "The window tax rolls", "records trade",
        "Clerks counted every window on the street for twenty years.",
        [["society", "Compare assessments"], ["crafting", "Reconstruct the facades"], ["perception", "Find altered numerals"]],
        "Interview a retired assessor.", "A renumbered house sends the search astray.", "A missing window suggests a sealed room."),
    source("wilderness", "rings", "Orchard of scars", "plants time",
        "Parallel burns mark trees of very different ages.",
        [["nature", "Date the growth rings"], ["survival", "Trace the fire line"], ["medicine", "Compare healed tissue"]],
        "Question the oldest tree.", "A lightning scar confuses the pattern.", "The fires followed an old boundary."),
    source("underground", "fossils", "A staircase of shells", "stone water",
        "Fossil shells form a stripe that vanishes into the ceiling.",
        [["survival", "Rebuild the old shoreline"], ["nature", "Identify the habitat"], ["crafting", "Compare the cuts in the rock"]],
        "Take a rubbing across several steps.", "One loose block comes from another seam.", "A second staircase continues above the ceiling."),
    source("dungeon", "meals", "The last meal orders", "records food",
        "Meal tickets hang in order beside an abandoned serving hatch.",
        [["society", "Compare rations by rank"], ["medicine", "Read the dietary restrictions"], ["thievery", "Identify substituted tickets"]],
        "Trace the delivery route.", "Two prisoners shared a number.", "Someone kept ordering meals for an empty cell."),
    source("sea", "soundings", "Knots in a log line", "ship records",
        "A sailor tied colored threads into a depth line after each voyage.",
        [["lore:sailing", "Recreate the soundings"], ["crafting", "Account for rope shrinkage"], ["nature", "Correct for tide"]],
        "Check the line against a known anchorage.", "One voyage used a replacement line.", "A shoal moved against the current."),
    source("court", "music", "The censored score", "music writing",
        "The musicians’ copies disagree about the last verse.",
        [["performance", "Restore the missing cadence"], ["society", "Identify a forbidden dedication"], ["deception", "Recognize a planted variation"]],
        "Ask a singer to hum the old refrain.", "A rehearsal joke looks like a clue.", "The melody spells out a family motto."),
    source("haunted", "glass", "A mirror of departures", "spirits time",
        "Figures in the glass leave the room in reverse order.",
        [["occultism", "Sort the layers of memory"], ["perception", "Track a recurring face"], ["religion", "Separate ghosts from reflections"]],
        "Show the mirror a familiar keepsake.", "A reflection of the investigator joins the procession.", "The first person to enter never left.")
];

// Guests and portable evidence can travel to any of the seven settings.
contacts.push(
    npc("any", "courier", "Eska, the missing courier", "travel duty",
        "Eska smooths the same crumpled receipt with a thumb.",
        [["survival", "Trace the route on the receipt"], ["diplomacy", "Offer a safe return"], ["deception", "Imply the debt was paid"]],
        "Find someone who can witness delivery.", "Eska folds the receipt away.", "A reputation for punctuality matters most.", "Money settles every debt.", "Eska can take a message past the next checkpoint."),
    npc("any", "witness", "Fen, a reluctant witness", "secrets art",
        "Fen draws faces in the dust, then wipes them away.",
        [["crafting", "Complete a sketch from memory"], ["diplomacy", "Arrange a private hearing"], ["society", "Invoke a witness custom"]],
        "Offer a way to testify anonymously.", "Fen rubs out a face.", "Fen needs protection from recognition.", "Fen wants public thanks.", "Fen identifies a stranger the party saw earlier."),
    npc("any", "healer", "Lio, travelling surgeon", "care duty",
        "Lio stitches a torn glove with the last of a spool of silk.",
        [["medicine", "Offer to split a patient list"], ["nature", "Find a substitute for silk"], ["deception", "Claim relief is coming"]],
        "Repair a piece of medical equipment.", "Lio returns to work.", "Reliable help is scarce.", "A flattering title will win Lio over.", "Lio offers directions to a safe resting place."),
    npc("any", "singer", "Reed, a collector of endings", "music history",
        "Reed hums the first bars of a ballad and waits for someone to finish it.",
        [["performance", "Supply a lost verse"], ["religion", "Identify a borrowed hymn"], ["occultism", "Hear the hidden refrain"]],
        "Tell the story from a different perspective.", "Reed starts the tune again.", "Reed likes a surprise ending.", "Reed insists on a single canonical version.", "Reed names the last stranger who knew the song.")
);
sources.push(
    source("any", "seals", "A packet of broken seals", "writing trade",
        "A linen bag holds fragments of wax from a dozen letters.",
        [["crafting", "Fit the fragments together"], ["society", "Identify the signatories"], ["thievery", "Spot a copied seal"]],
        "Take impressions of the marks.", "Two seals share the same initials.", "One letter was opened and sealed again."),
    source("any", "atlas", "The pocket atlas", "travel records",
        "A folded map is worn through along a single winding line.",
        [["survival", "Reconstruct the travelled route"], ["perception", "Find erased landmarks"], ["nature", "Date the seasonal markings"]],
        "Compare the creases against a local guide’s route.", "A fold hides a turn.", "The route ends where the map claims there is no road."),
    source("any", "box", "A musician’s case", "music secrets",
        "Tiny marks inside the lid repeat in groups of four.",
        [["performance", "Play the marked rhythm"], ["occultism", "Recognize a mnemonic chant"], ["crafting", "Identify which tool made the marks"]],
        "Tap out the rhythm for a witness.", "An extra beat spoils the sequence.", "Someone used the tune as a countersign."),
    source("any", "letters", "Two accounts of one night", "time writing",
        "Two letters describe the same meeting under different moons.",
        [["nature", "Check the lunar dates"], ["deception", "Identify a rehearsed alibi"], ["society", "Recognize an obsolete calendar"]],
        "Find a third witness.", "The signatures have been switched.", "The meeting happened twice.")
);
