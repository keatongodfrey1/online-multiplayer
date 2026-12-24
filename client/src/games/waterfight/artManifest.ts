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
     "w": 596,
     "h": 961,
     "foot": 298,
     "mx": 23,
     "my": 149
    },
    "fire": {
     "w": 628,
     "h": 940,
     "foot": 314,
     "mx": 6,
     "my": 136
    },
    "recoil": {
     "w": 508,
     "h": 982,
     "foot": 280,
     "mx": 0,
     "my": 52
    },
    "dodge": {
     "w": 624,
     "h": 939,
     "foot": 312,
     "mx": 95,
     "my": 94
    },
    "dodge_smear": {
     "w": 611,
     "h": 1002,
     "foot": 316,
     "mx": 0,
     "my": 128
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
   "final": false,
   "poses": {
    "ready": {
     "w": 348,
     "h": 1000,
     "foot": 162,
     "mx": 6,
     "my": 512
    }
   }
  },
  "trickster": {
   "final": false,
   "poses": {
    "ready": {
     "w": 346,
     "h": 1000,
     "foot": 179,
     "mx": 10,
     "my": 488
    }
   }
  },
  "speedster": {
   "final": false,
   "poses": {
    "ready": {
     "w": 368,
     "h": 1000,
     "foot": 204,
     "mx": 1,
     "my": 288
    }
   }
  },
  "survivor": {
   "final": false,
   "poses": {
    "ready": {
     "w": 384,
     "h": 1000,
     "foot": 200,
     "mx": 0,
     "my": 350
    }
   }
  },
  "tycoon": {
   "final": false,
   "poses": {
    "ready": {
     "w": 309,
     "h": 1000,
     "foot": 149,
     "mx": 2,
     "my": 486
    }
   }
  }
 },
 "letters": {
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
  "title_storm_cloud": [
   1000,
   620
  ],
  "word_dodged": [
   1000,
   454
  ],
  "word_missed": [
   1000,
   457
  ],
  "word_power_throw": [
   1000,
   735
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
  "word_winner": [
   1000,
   517
  ],
  "word_your_turn": [
   1000,
   864
  ]
 }
};
