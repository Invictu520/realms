/* Card data: [key, strength, suit, English name, German name].
   "|" marks where a long name may break on a narrow tile.
   Names and strengths follow the printed cards; list compiled from
   Fantasy Realms Scoring (c) 2021 benjamin-klamerek, MIT License (see LICENSES.txt). */
(function (root) {
  'use strict';

  const BASE = [
    ['rangers', 5, 'army', 'Rangers', 'Wald|läufer'],
    ['elvenArchers', 10, 'army', 'Elven Archers', 'Elben|schützen'],
    ['dwarvishInfantry', 15, 'army', 'Dwarvish Infantry', 'Zwergen|infanterie'],
    ['lightCavalry', 17, 'army', 'Light Cavalry', 'Leichte Kavallerie'],
    ['knights', 20, 'army', 'Knights', 'Ritter'],

    ['protectionRune', 1, 'artifact', 'Protection Rune', 'Rune des Schutzes'],
    ['worldTree', 2, 'artifact', 'World Tree', 'Welten|baum'],
    ['bookOfChanges', 3, 'artifact', 'Book of Changes', 'Buch der Verände|rung'],
    ['shieldOfKeth', 4, 'artifact', 'Shield of Keth', 'Schild von Keth'],
    ['gemOfOrder', 5, 'artifact', 'Gem of Order', 'Juwel der Ordnung'],

    ['warhorse', 6, 'beast', 'Warhorse', 'Schlacht|ross'],
    ['unicorn', 9, 'beast', 'Unicorn', 'Einhorn'],
    ['hydra', 12, 'beast', 'Hydra', 'Hydra'],
    ['dragon', 30, 'beast', 'Dragon', 'Drache'],
    ['basilisk', 35, 'beast', 'Basilisk', 'Basilisk'],

    ['candle', 2, 'flame', 'Candle', 'Kerze'],
    ['fireElemental', 4, 'flame', 'Fire Elemental', 'Feuer|wesen'],
    ['forge', 9, 'flame', 'Forge', 'Schmiede'],
    ['lightning', 11, 'flame', 'Lightning', 'Blitz'],
    ['wildfire', 40, 'flame', 'Wildfire', 'Busch|feuer'],

    ['fountainOfLife', 1, 'flood', 'Fountain of Life', 'Quelle des Lebens'],
    ['waterElemental', 4, 'flood', 'Water Elemental', 'Wasser|wesen'],
    ['island', 14, 'flood', 'Island', 'Insel'],
    ['swamp', 18, 'flood', 'Swamp', 'Sumpf'],
    ['greatFlood', 32, 'flood', 'Great Flood', 'Große Flut'],

    ['earthElemental', 4, 'land', 'Earth Elemental', 'Erd|wesen'],
    ['cavern', 6, 'land', 'Cavern', 'Höhle'],
    ['forest', 7, 'land', 'Forest', 'Wald'],
    ['bellTower', 8, 'land', 'Bell Tower', 'Glocken|turm'],
    ['mountain', 9, 'land', 'Mountain', 'Gebirge'],

    ['princess', 2, 'leader', 'Princess', 'Prinzessin'],
    ['warlord', 4, 'leader', 'Warlord', 'Kriegs|herr'],
    ['queen', 6, 'leader', 'Queen', 'Königin'],
    ['king', 8, 'leader', 'King', 'König'],
    ['empress', 15, 'leader', 'Empress', 'Kaiserin'],

    ['magicWand', 1, 'weapon', 'Magic Wand', 'Zauber|stab'],
    ['elvenLongbow', 3, 'weapon', 'Elven Longbow', 'Elbischer Bogen'],
    ['swordOfKeth', 7, 'weapon', 'Sword of Keth', 'Schwert von Keth'],
    ['warship', 23, 'weapon', 'Warship', 'Kriegs|schiff'],
    ['warDirigible', 35, 'weapon', 'War Dirigible', 'Kampf|zeppelin'],

    ['airElemental', 4, 'weather', 'Air Elemental', 'Luft|wesen'],
    ['rainstorm', 8, 'weather', 'Rainstorm', 'Regen|sturm'],
    ['whirlwind', 13, 'weather', 'Whirlwind', 'Wirbel|sturm'],
    ['smoke', 27, 'weather', 'Smoke', 'Rauch'],
    ['blizzard', 30, 'weather', 'Blizzard', 'Blizzard'],

    ['necromancer', 3, 'wizard', 'Necro|mancer', 'Toten|beschwörer'],
    ['enchantress', 5, 'wizard', 'Enchant|ress', 'Magierin'],
    ['collector', 7, 'wizard', 'Collector', 'Sammler'],
    ['beastmaster', 9, 'wizard', 'Beast|master', 'Herr der Bestien'],
    ['warlockLord', 25, 'wizard', 'Warlock Lord', 'Hexen|meister'],

    ['shapeshifter', 0, 'wild', 'Shape|shifter', 'Gestalt|wandler'],
    ['mirage', 0, 'wild', 'Mirage', 'Spiegelung'],
    ['doppelganger', 0, 'wild', 'Doppel|gänger', 'Doppel|gänger'],
  ];

  const PROMO = [
    ['jester', 3, 'wizard', 'Jester', 'Hofnarr'],
    ['phoenix', 14, 'beast', 'Phoenix', 'Phönix'],
  ];

  /* The Cursed Hoard / Der verfluchte Schatz */
  const EXTRA = [
    ['chapel', 2, 'building', 'Chapel', 'Kapelle'],
    ['dungeon', 7, 'building', 'Dungeon', 'Verlies'],
    ['castle', 10, 'building', 'Castle', 'Burg'],
    ['crypt', 21, 'building', 'Crypt', 'Gruft'],
    ['garden', 11, 'land', 'Garden', 'Garten'],
    ['genie', -50, 'outsider', 'Genie', 'Dschinn'],
    ['judge', 11, 'outsider', 'Judge', 'Richter'],
    ['angel', 16, 'outsider', 'Angel', 'Engel'],
    ['leprechaun', 20, 'outsider', 'Lepre|chaun', 'Kobold'],
    ['demon', 45, 'outsider', 'Demon', 'Dämon'],
    ['ghoul', 8, 'undead', 'Ghoul', 'Ghul'],
    ['darkQueen', 10, 'undead', 'Dark Queen', 'Dunkle Königin'],
    ['specter', 12, 'undead', 'Specter', 'Gespenst'],
    ['lich', 13, 'undead', 'Lich', 'Lich'],
    ['deathKnight', 14, 'undead', 'Death Knight', 'Todes|ritter'],
  ];

  const ITEMS = [
    ['sarcophagus', 5, 'item', 'Sarco|phagus', 'Sarkophag'],
    ['blindfold', 5, 'item', 'Blindfold', 'Augen|binde'],
    ['spyglass', -1, 'item', 'Spyglass', 'Fernglas'],
    ['bookOfProphecy', -1, 'item', 'Book of Prophecy', 'Buch der Prophe|zeiungen'],
    ['crystalBall', -1, 'item', 'Crystal Ball', 'Kristall|kugel'],
    ['marketWagon', -2, 'item', 'Market Wagon', 'Markt|wagen'],
    ['backpack', -2, 'item', 'Backpack', 'Rucksack'],
    ['shovel', -2, 'item', 'Shovel', 'Schaufel'],
    ['crystalLens', -2, 'item', 'Crystal Lens', 'Kristall Linse'],
    ['larcenousGloves', -3, 'item', 'Larcenous Gloves', 'Diebische Hand|schuhe'],
    ['junkyardMap', -3, 'item', 'Junkyard Map', 'Schrott|platz Karte'],
    ['sealedVault', -4, 'item', 'Sealed Vault', 'Verschlos|sener Tresor'],
    ['wingedBoots', -4, 'item', 'Winged Boots', 'Geflügelte Stiefel'],
    ['staffOfTransmutation', -4, 'item', 'Staff of Transmu|tation', 'Stab der Transmu|tation'],
    ['rake', -4, 'item', 'Rake', 'Harke'],
    ['treasureChest', -5, 'item', 'Treasure Chest', 'Schatz|truhe'],
    ['fishhook', -6, 'item', 'Fishhook', 'Angel|haken'],
    ['repairKit', -6, 'item', 'Repair Kit', 'Reparatur|set'],
    ['hourglass', -7, 'item', 'Hourglass', 'Sanduhr'],
    ['goldMirror', -8, 'item', 'Gold Mirror', 'Goldener Spiegel'],
    ['cauldron', -9, 'item', 'Cauldron', 'Hexen|kessel'],
    ['lantern', -10, 'item', 'Lantern', 'Laterne'],
    ['portal', -20, 'item', 'Portal', 'Portal'],
    ['wishingRing', -30, 'item', 'Wishing Ring', 'Wunsch|ring'],
  ];

  const CARDS = {};
  for (const [set, rows] of [['base', BASE], ['promo', PROMO], ['extra', EXTRA], ['items', ITEMS]]) {
    for (const [k, v, s, en, de] of rows) CARDS[k] = { k, v, s, set, en, de };
  }

  /* Suits in the order of the printed card numbers. */
  const SUITS = ['land', 'flood', 'weather', 'flame', 'army', 'wizard', 'leader', 'beast', 'weapon', 'artifact'];
  const EXTRA_SUITS = ['building', 'outsider', 'undead'];

  root.FR = { CARDS, SUITS, EXTRA_SUITS };
})(typeof globalThis !== 'undefined' ? globalThis : window);
