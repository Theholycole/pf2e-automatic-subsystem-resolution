# PF2e Automatic Subsystem Resolution

Build and run Pathfinder Second Edition's subsystems in Foundry VTT. Pick a kind of scene, a place and a level, and the module fills in challenges, skills and DCs you can change. Players roll from their own windows, and the results keep the score.

## What it does

- **Scenes**: chases, infiltrations, research, influence, and custom Victory Point or diminishing point scenes. Each comes with suggested challenges, several ways past each one, and room for ideas the players bring.
- **Group checks**: everyone rolls, one leads, or the majority decides, with DCs by level, rank or your own number.
- **Journeys**: travel, camping, hexploration and exploration activities, day by day.
- **Downtime**: Earn Income, Craft, Retrain, living costs and your own projects, with a confirmation step before anything counts as paid.
- **Duels**: initiative by round, ties and the ways a duel can end.
- **Rituals**: pick any ritual PF2e has. The module fills in the casters' checks, DCs, time and cost for you to confirm, carries the secondary results into the primary check and shows the ritual's own text for the result. With [PF2e Automatic Spell Resolution](https://github.com/Theholycole/pf2e-automatic-spell-resolution) 0.13 or later, **Apply result** puts it on the characters for the rituals that module supports.
- **Campaign**: reputation, leadership and open story threads.
- **Vehicles**: drive, run over, ram and lose control on the map. Everyone on the deck comes along.
- **Vehicle list**: a Vehicles tab at the end of PF2e's Compendium Browser, with filters for how they travel, size, rarity, traits, level and source. It lists PF2e's own vehicles and this module's compendium, which adds the planar skiff. Vehicles whose numbers in PF2e's compendium differ from [Archives of Nethys](https://2e.aonprd.com/Vehicles.aspx) open and import with the printed ones.
- **Siege weapons**: load, aim, launch, ram and move them with a crew. The map shows the area before you commit.

## How to use it

Choose the flag button, **Subsystems**, in the token controls. The GM sees every scene and record there, and can build new ones. Players see what has been shared with them.

For a vehicle or siege weapon, select its token and use the button beside it. The GM can add a new siege weapon from the Subsystems window.

The module doesn't change character sheets. Damage, saves and coins stay with PF2e's own buttons and the GM.

## Install

In Foundry, choose **Add-on Modules**, **Install Module**, and paste this manifest URL:

`https://github.com/Theholycole/pf2e-automatic-subsystem-resolution/releases/latest/download/module.json`

## Needs

Foundry VTT 14 and PF2e 8.5 or later. A GM has to be connected for players to roll or move anything.

## Privacy

Player windows get only what has been shared. Foundry can still send journal and token data to players' browsers even when nothing on screen shows it, so keep real secrets outside the world. See the [storage notes](docs/contract.md#hidden-information).

MIT licensed (see [LICENSE](LICENSE)). The planar skiff's game statistics are from Paizo's Pathfinder Rage of Elements; its description is written for this module. For developers: [the working contract](docs/contract.md).
