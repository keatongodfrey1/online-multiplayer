/** Written by scripts/import-waterfight-art.py (npm run art:waterfight). Don't edit by hand. */
export interface PoseArt {
  w: number;
  h: number;
  /** Where the feet are, from the left. */
  foot: number;
  /** Where the water comes out. */
  mx: number;
  my: number;
}
export const MANIFEST: {
  fighters: Record<string, { final: boolean; poses: Record<string, PoseArt> }>;
  letters: Record<string, number[]>;
  pictures: Record<string, number[]>;
} = {
 "fighters": {
  "striker": {
   "final": true,
   "poses": {
    "ready": {
     "w": 582,
     "h": 1000,
     "foot": 310,
     "mx": 0,
     "my": 126
    },
    "windup": {
     "w": 648,
     "h": 932,
     "foot": 290,
     "mx": 200,
     "my": 486
    },
    "fire": {
     "w": 661,
     "h": 836,
     "foot": 344,
     "mx": 0,
     "my": 166
    },
    "recoil": {
     "w": 508,
     "h": 982,
     "foot": 280,
     "mx": 0,
     "my": 52
    },
    "special": {
     "w": 675,
     "h": 754,
     "foot": 295,
     "mx": 117,
     "my": 410
    },
    "dodge": {
     "w": 663,
     "h": 949,
     "foot": 193,
     "mx": 77,
     "my": 54
    },
    "dodge_smear": {
     "w": 620,
     "h": 976,
     "foot": 170,
     "mx": 6,
     "my": 53
    },
    "hit": {
     "w": 588,
     "h": 1002,
     "foot": 328,
     "mx": 0,
     "my": 128
    },
    "soaked": {
     "w": 485,
     "h": 976,
     "foot": 260,
     "mx": 27,
     "my": 521
    },
    "win": {
     "w": 583,
     "h": 1021,
     "foot": 307,
     "mx": 1,
     "my": 50
    },
    "portrait": {
     "w": 900,
     "h": 1012,
     "foot": 482,
     "mx": 0,
     "my": 491
    }
   }
  },
  "guardian": {
   "final": true,
   "poses": {
    "ready": {
     "w": 616,
     "h": 1000,
     "foot": 333,
     "mx": 1,
     "my": 210
    },
    "windup": {
     "w": 693,
     "h": 919,
     "foot": 346,
     "mx": 1,
     "my": 176
    },
    "throw": {
     "w": 704,
     "h": 919,
     "foot": 362,
     "mx": 2,
     "my": 422
    },
    "special": {
     "w": 668,
     "h": 861,
     "foot": 342,
     "mx": 0,
     "my": 412
    },
    "dodge": {
     "w": 712,
     "h": 936,
     "foot": 398,
     "mx": 0,
     "my": 118
    },
    "dodge_smear": {
     "w": 716,
     "h": 936,
     "foot": 402,
     "mx": 1,
     "my": 170
    },
    "hit": {
     "w": 673,
     "h": 930,
     "foot": 224,
     "mx": 2,
     "my": 48
    },
    "soaked": {
     "w": 677,
     "h": 782,
     "foot": 301,
     "mx": 270,
     "my": 278
    },
    "win": {
     "w": 497,
     "h": 996,
     "foot": 230,
     "mx": 32,
     "my": 99
    },
    "portrait": {
     "w": 900,
     "h": 1248,
     "foot": 474,
     "mx": 36,
     "my": 677
    }
   }
  },
  "trickster": {
   "final": true,
   "poses": {
    "ready": {
     "w": 669,
     "h": 1000,
     "foot": 368,
     "mx": 1,
     "my": 358
    },
    "windup": {
     "w": 666,
     "h": 1000,
     "foot": 347,
     "mx": 2,
     "my": 461
    },
    "throw": {
     "w": 811,
     "h": 738,
     "foot": 438,
     "mx": 2,
     "my": 210
    },
    "special": {
     "w": 698,
     "h": 1000,
     "foot": 397,
     "mx": 1,
     "my": 252
    },
    "dodge": {
     "w": 715,
     "h": 1024,
     "foot": 244,
     "mx": 1,
     "my": 276
    },
    "dodge_smear": {
     "w": 732,
     "h": 1050,
     "foot": 384,
     "mx": 3,
     "my": 298
    },
    "hit": {
     "w": 639,
     "h": 1048,
     "foot": 312,
     "mx": 20,
     "my": 304
    },
    "soaked": {
     "w": 401,
     "h": 1017,
     "foot": 188,
     "mx": 11,
     "my": 365
    },
    "win": {
     "w": 810,
     "h": 1208,
     "foot": 400,
     "mx": 1,
     "my": 318
    },
    "portrait": {
     "w": 900,
     "h": 1193,
     "foot": 450,
     "mx": 65,
     "my": 603
    }
   }
  },
  "speedster": {
   "final": true,
   "poses": {
    "ready": {
     "w": 613,
     "h": 1000,
     "foot": 306,
     "mx": 5,
     "my": 374
    },
    "windup": {
     "w": 632,
     "h": 1036,
     "foot": 329,
     "mx": 3,
     "my": 350
    },
    "throw": {
     "w": 690,
     "h": 895,
     "foot": 570,
     "mx": 1,
     "my": 149
    },
    "special": {
     "w": 685,
     "h": 994,
     "foot": 352,
     "mx": 1,
     "my": 333
    },
    "dodge": {
     "w": 717,
     "h": 656,
     "foot": 358,
     "mx": 75,
     "my": 344
    },
    "dodge_smear": {
     "w": 712,
     "h": 626,
     "foot": 124,
     "mx": 53,
     "my": 146
    },
    "hit": {
     "w": 711,
     "h": 790,
     "foot": 511,
     "mx": 78,
     "my": 416
    },
    "soaked": {
     "w": 357,
     "h": 1006,
     "foot": 184,
     "mx": 11,
     "my": 111
    },
    "win": {
     "w": 502,
     "h": 869,
     "foot": 217,
     "mx": 1,
     "my": 41
    },
    "portrait": {
     "w": 900,
     "h": 1213,
     "foot": 534,
     "mx": 0,
     "my": 526
    }
   }
  },
  "survivor": {
   "final": true,
   "poses": {
    "ready": {
     "w": 596,
     "h": 1000,
     "foot": 270,
     "mx": 54,
     "my": 267
    },
    "windup": {
     "w": 626,
     "h": 986,
     "foot": 292,
     "mx": 76,
     "my": 532
    },
    "fire": {
     "w": 690,
     "h": 948,
     "foot": 354,
     "mx": 0,
     "my": 208
    },
    "special": {
     "w": 676,
     "h": 1010,
     "foot": 326,
     "mx": 17,
     "my": 512
    },
    "dodge": {
     "w": 415,
     "h": 796,
     "foot": 258,
     "mx": 10,
     "my": 322
    },
    "dodge_smear": {
     "w": 664,
     "h": 925,
     "foot": 325,
     "mx": 17,
     "my": 423
    },
    "hit": {
     "w": 691,
     "h": 1013,
     "foot": 240,
     "mx": 1,
     "my": 512
    },
    "soaked": {
     "w": 501,
     "h": 768,
     "foot": 249,
     "mx": 32,
     "my": 401
    },
    "win": {
     "w": 606,
     "h": 1032,
     "foot": 288,
     "mx": 141,
     "my": 260
    },
    "portrait": {
     "w": 900,
     "h": 1238,
     "foot": 444,
     "mx": 125,
     "my": 339
    }
   }
  },
  "tycoon": {
   "final": true,
   "poses": {
    "ready": {
     "w": 477,
     "h": 1000,
     "foot": 204,
     "mx": 105,
     "my": 354
    },
    "windup": {
     "w": 523,
     "h": 1002,
     "foot": 230,
     "mx": 9,
     "my": 397
    },
    "fire": {
     "w": 650,
     "h": 878,
     "foot": 348,
     "mx": 0,
     "my": 122
    },
    "special": {
     "w": 638,
     "h": 1013,
     "foot": 314,
     "mx": 8,
     "my": 510
    },
    "dodge": {
     "w": 520,
     "h": 907,
     "foot": 294,
     "mx": 1,
     "my": 332
    },
    "dodge_smear": {
     "w": 581,
     "h": 942,
     "foot": 280,
     "mx": 0,
     "my": 406
    },
    "hit": {
     "w": 579,
     "h": 953,
     "foot": 297,
     "mx": 2,
     "my": 238
    },
    "soaked": {
     "w": 325,
     "h": 990,
     "foot": 160,
     "mx": 1,
     "my": 386
    },
    "win": {
     "w": 590,
     "h": 969,
     "foot": 98,
     "mx": 1,
     "my": 457
    },
    "portrait": {
     "w": 900,
     "h": 1284,
     "foot": 456,
     "mx": 5,
     "my": 486
    }
   }
  }
 },
 "letters": {
  "logo_stacked": [
   1000,
   662
  ],
  "logo_wide": [
   1000,
   214
  ],
  "mode_chaos": [
   1000,
   573
  ],
  "mode_normal": [
   1000,
   406
  ],
  "mode_quick": [
   1000,
   510
  ],
  "move_cannonball": [
   1000,
   540
  ],
  "move_quick_hands": [
   1000,
   579
  ],
  "move_second_wind": [
   1000,
   585
  ],
  "move_sticky_fingers": [
   1000,
   543
  ],
  "move_vip_pass": [
   851,
   669
  ],
  "move_water_wall": [
   1000,
   589
  ],
  "name_guardian": [
   1000,
   352
  ],
  "name_speedster": [
   1000,
   332
  ],
  "name_striker": [
   1000,
   410
  ],
  "name_survivor": [
   1000,
   307
  ],
  "name_trickster": [
   1000,
   381
  ],
  "name_tycoon": [
   1000,
   389
  ],
  "title_storm_cloud": [
   1000,
   620
  ],
  "word_blocked": [
   1000,
   468
  ],
  "word_brr": [
   1000,
   619
  ],
  "word_comeback": [
   1000,
   468
  ],
  "word_dodged": [
   1000,
   454
  ],
  "word_draw": [
   1000,
   537
  ],
  "word_missed": [
   1000,
   457
  ],
  "word_power_throw": [
   1000,
   735
  ],
  "word_redirect": [
   1000,
   530
  ],
  "word_saved": [
   1000,
   522
  ],
  "word_soaked": [
   1000,
   508
  ],
  "word_splash": [
   1000,
   619
  ],
  "word_sudden_death": [
   1000,
   695
  ],
  "word_towel": [
   1000,
   509
  ],
  "word_water_trap": [
   1000,
   755
  ],
  "word_winner": [
   1000,
   517
  ],
  "word_your_turn": [
   1000,
   864
  ]
 },
 "pictures": {
  "card_back": [
   571,
   800
  ],
  "card_backpack": [
   401,
   440
  ],
  "card_balloon": [
   440,
   413
  ],
  "card_cardswap": [
   440,
   424
  ],
  "card_dodge": [
   440,
   419
  ],
  "card_dodge_guardian": [
   376,
   440
  ],
  "card_dodge_speedster": [
   440,
   401
  ],
  "card_dodge_striker": [
   320,
   440
  ],
  "card_dodge_survivor": [
   298,
   440
  ],
  "card_dodge_trickster": [
   426,
   440
  ],
  "card_dodge_tycoon": [
   303,
   440
  ],
  "card_event": [
   381,
   440
  ],
  "card_firstaid": [
   420,
   440
  ],
  "card_flashflood": [
   440,
   411
  ],
  "card_freezeout": [
   440,
   423
  ],
  "card_giant": [
   389,
   440
  ],
  "card_goggles": [
   440,
   402
  ],
  "card_golden": [
   432,
   440
  ],
  "card_hiddenstash": [
   437,
   440
  ],
  "card_launcher": [
   440,
   439
  ],
  "card_lemonadespill": [
   413,
   440
  ],
  "card_lifeguard": [
   440,
   431
  ],
  "card_mega": [
   440,
   416
  ],
  "card_needle": [
   440,
   436
  ],
  "card_pickpocket": [
   391,
   440
  ],
  "card_power_throw": [
   410,
   440
  ],
  "card_rapidfire": [
   440,
   382
  ],
  "card_redirect": [
   416,
   440
  ],
  "card_sabotage": [
   440,
   433
  ],
  "card_sneakypeek": [
   440,
   432
  ],
  "card_soaker": [
   440,
   373
  ],
  "card_splashzone": [
   440,
   409
  ],
  "card_switcheroo": [
   440,
   403
  ],
  "card_towel": [
   440,
   410
  ],
  "card_treasure": [
   434,
   440
  ],
  "card_triplesplash": [
   440,
   428
  ],
  "card_umbrella": [
   440,
   439
  ],
  "card_watertrap": [
   366,
   440
  ],
  "card_wild": [
   427,
   440
  ],
  "coin": [
   176,
   200
  ],
  "event_calm_waters": [
   760,
   507
  ],
  "event_downpour": [
   760,
   507
  ],
  "event_false_alarm": [
   760,
   507
  ],
  "event_gentle_breeze": [
   760,
   507
  ],
  "event_heatwave": [
   760,
   507
  ],
  "event_leaky_bucket": [
   760,
   507
  ],
  "event_lightning": [
   760,
   507
  ],
  "event_lost_and_found": [
   760,
   507
  ],
  "event_mudslide": [
   760,
   507
  ],
  "event_rainbow": [
   760,
   507
  ],
  "event_spring_cleaning": [
   760,
   507
  ],
  "event_storm_surge": [
   760,
   507
  ],
  "event_sunbreak": [
   760,
   507
  ],
  "event_supply_cache": [
   760,
   507
  ],
  "event_supply_drop": [
   760,
   507
  ],
  "event_targeted_storm": [
   760,
   507
  ],
  "event_tidal_wave": [
   760,
   507
  ],
  "event_treasure_chest": [
   760,
   507
  ],
  "event_water_park_pass": [
   760,
   507
  ],
  "heart_empty": [
   200,
   178
  ],
  "heart_full": [
   179,
   200
  ],
  "splash_hit": [
   527,
   560
  ],
  "splash_miss": [
   560,
   539
  ],
  "storm_cloud": [
   760,
   701
  ]
 }
};
