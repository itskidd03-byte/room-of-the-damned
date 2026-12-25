# 3D model licences and sources

Every model used by Room of the Damned comes from the free Quaternius 3D packs by Quaternius (quaternius.com).
Quaternius packs are released under the CC0 1.0 Universal public domain licence (commercial use allowed, no attribution required).
We keep this attribution and the licence copy on purpose.

- Licence copy: [LICENSE-CC0.txt](quaternius/LICENSE-CC0.txt)
- Licence text: https://creativecommons.org/publicdomain/zero/1.0/
- Author: Quaternius - https://quaternius.com/

## Files in the game (113 GLB models)

```
characters/Female_Alternative.glb
characters/Female_Casual.glb
characters/Female_Dress.glb
characters/Female_TankTop.glb
characters/Male_Casual.glb
characters/Male_LongSleeve.glb
characters/Male_Shirt.glb
characters/Male_Suit.glb
cyberpunk/AC.glb
cyberpunk/Antenna_1.glb
cyberpunk/Collectible_Gear.glb
cyberpunk/Computer.glb
cyberpunk/Computer_Large.glb
cyberpunk/Fence.glb
cyberpunk/Tank.glb
cyberpunk/Turret_GunDouble.glb
guns/AR_1.glb
guns/AR_2.glb
guns/AR_3.glb
guns/AR_4.glb
guns/AR_5.glb
guns/AR_6.glb
guns/Barrel_AR_1.glb
guns/Barrel_Pistol_1.glb
guns/Grenade.glb
guns/Grip_AR_1.glb
guns/Magazine_AR.glb
guns/Pistol_2.glb
guns/Pistol_3.glb
guns/SMG_1.glb
guns/SMG_2.glb
guns/Scope_1.glb
guns/Scope_2.glb
guns/Sight_1.glb
guns/Sniper_1.glb
guns/Sniper_2.glb
guns/Sniper_3.glb
house_interior/Bed_Bunk.glb
house_interior/Bed_King.glb
house_interior/Bed_Single.glb
house_interior/Chair_2.glb
house_interior/Chair_3.glb
house_interior/Drawer_1.glb
house_interior/Drawer_4.glb
house_interior/Kitchen_Cabinet2.glb
house_interior/Kitchen_Oven.glb
house_interior/Shelf_Large.glb
house_interior/Stool.glb
house_interior/Table_RoundSmall.glb
house_interior/Window_Large1.glb
house_interior/Window_Small1.glb
medieval_weapons/Axe_Small.glb
medieval_weapons/Dagger.glb
medieval_weapons/Dagger_2.glb
medieval_weapons/Hammer_Double.glb
medieval_weapons/Hammer_Small.glb
medieval_weapons/Shield_Heater.glb
medieval_weapons/Sword_2.glb
rpg_items/Armor_Black.glb
rpg_items/Armor_Metal.glb
rpg_items/Armor_Metal2.glb
rpg_items/Axe_small.glb
rpg_items/Bone.glb
rpg_items/Book1_Closed.glb
rpg_items/Chest_Closed.glb
rpg_items/Gold_Ingots.glb
rpg_items/Hammer_Double.glb
rpg_items/Key1.glb
rpg_items/Mineral.glb
rpg_items/Parchment.glb
rpg_items/Potion1_Filled.glb
rpg_items/Potion2_Filled.glb
rpg_items/Potion3_Filled.glb
rpg_items/Potion4_Filled.glb
rpg_items/Potion5_Filled.glb
rpg_items/Pouch.glb
sci_fi/Props_Base.glb
sci_fi/Props_Capsule.glb
sci_fi/Props_ComputerSmall.glb
sci_fi/Props_ContainerFull.glb
sci_fi/Props_Crate.glb
sci_fi/Props_CrateLong.glb
sci_fi/Props_Laser.glb
sci_fi/Props_Pod.glb
sci_fi/Props_Shelf_Tall.glb
sci_fi/Props_Vessel.glb
sci_fi/Props_Vessel_Short.glb
sci_fi/Props_Vessel_Tall.glb
survival/Axe.glb
survival/Backpack.glb
survival/Bandages.glb
survival/Battery_Big.glb
survival/BearTrap_Open.glb
survival/Can_Broken.glb
survival/Can_Open.glb
survival/Can_Red.glb
survival/FirstAidKit_Hard.glb
survival/FlareGun.glb
survival/GasCan.glb
survival/Knife.glb
survival/Pistol_1.glb
survival/Pistol_2.glb
survival/Pot.glb
survival/PropaneTank.glb
survival/Radio.glb
survival/Revolver_1.glb
survival/Revolver_3.glb
survival/Shotgun_1.glb
survival/Shotgun_2.glb
survival/Shotgun_SawedOff.glb
survival/Shovel.glb
survival/Trashcan.glb
survival/WoodLog.glb
```

## Packs used
- characters: 8 files
- cyberpunk: 8 files
- guns: 21 files
- house_interior: 14 files
- medieval_weapons: 7 files
- rpg_items: 18 files
- sci_fi: 12 files
- survival: 25 files

## Download mirrors used
The downloads came from public GitHub mirrors of the same Quaternius CC0 packs:

- https://github.com/trebeljahr/quaternius-showcase (public/glb/<pack>/)
- https://github.com/bstrauss23/quaternius-models

Original packs: Low Poly Animated Men and Women, Ultimate House Interior Pack, Survival Pack, Modular Sci-Fi MegaKit, 50+ Low Poly Guns, CyberPunk Game Kit, Medieval Weapons, RPG Items.

## How models are used
- Furniture and workbenches (33 types), loot containers (7 types), weapons (27), weapon attachments, characters (rigged, 11 animation clips each), doors, windows and clutter.
- Models are scaled to real metres at load time, centred and floor- or centre-anchored so they drop onto the existing collision boxes.
- Distant static models use a merged low-detail LOD proxy at 14-18 m. Characters and weapons keep their full mesh.
- Materials are embedded vertex colours / small textures from the GLB files. Textures are capped at 512 px and anisotropy is limited to 2 for phone GPUs.

## Source manifest (model -> gameplay object)

See [SOURCES.md](SOURCES.md) for the per-object mapping.
