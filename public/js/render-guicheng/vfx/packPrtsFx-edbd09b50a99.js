// Effects for the six selection-pack operators, driven by the real PRTS prefab data
// (manifest 368, bundles battle/prefabs/effects/{dolris,amoris,tmoris,oblvns,mortis,makoto}.ab).
// Colors and durations below are measured from the game's ParticleSystem startColor / lengthInSec,
// not hand-picked. See README.md and prts-cues.json for the raw numbers.
const PRTS = {
  "skchr_am_doloris_1": {
    "shape": "chorus",
    "baseColor": "#ffc760",
    "phases": {
      "buff": {
        "color": "#caafb0",
        "dur": 5.0,
        "ps": 16,
        "tex": [
          "uika_13",
          "uika_14",
          "glow01"
        ]
      },
      "basicCast": {
        "color": "#ffffff",
        "dur": 5.0,
        "ps": 4,
        "tex": [
          "uika_11"
        ]
      },
      "heal": {
        "color": "#f6eadb",
        "dur": 5.06,
        "ps": 8,
        "tex": []
      },
      "buff:avemujica": {
        "color": "#dbd4cc",
        "dur": 5.0,
        "ps": 18,
        "tex": [
          "flower01 1",
          "sparks01",
          "dot04"
        ]
      },
      "heal:avemujica": {
        "color": "#f5e7d5",
        "dur": 3.0,
        "ps": 7,
        "tex": [
          "flower01 1",
          "ring05"
        ]
      }
    }
  },
  "skchr_am_doloris_2": {
    "shape": "chorus",
    "baseColor": "#ffc760",
    "phases": {
      "buff": {
        "color": "#b09c99",
        "dur": 35.0,
        "ps": 22,
        "tex": [
          "square01",
          "square02",
          "uika_21"
        ]
      },
      "hit": {
        "color": "#f4e9dc",
        "dur": 2.0,
        "ps": 9,
        "tex": [
          "hit_01"
        ]
      },
      "cast": {
        "color": "#f5e6e8",
        "dur": 1.0,
        "ps": 13,
        "tex": [
          "tmoris_13",
          "uika_22",
          "uika_23"
        ]
      },
      "basicCast": {
        "color": "#ffffff",
        "dur": 5.0,
        "ps": 4,
        "tex": [
          "uika_11"
        ]
      },
      "heal": {
        "color": "#f6eadb",
        "dur": 5.06,
        "ps": 8,
        "tex": []
      },
      "buff:avemujica": {
        "color": "#f8f6f5",
        "dur": 5.0,
        "ps": 134,
        "tex": [
          "flower01 1",
          "glow01",
          "sparks01"
        ]
      },
      "hit:avemujica": {
        "color": "#f7ecdb",
        "dur": 2.0,
        "ps": 9,
        "tex": [
          "flower01 1",
          "hit01",
          "ray01"
        ]
      },
      "heal:avemujica": {
        "color": "#f5e7d5",
        "dur": 3.0,
        "ps": 7,
        "tex": [
          "flower01 1",
          "ring05"
        ]
      }
    }
  },
  "skchr_am_amoris_1": {
    "shape": "drum",
    "baseColor": "#ff7a50",
    "phases": {
      "buff": {
        "color": "#ede0e5",
        "dur": 5.0,
        "ps": 7,
        "tex": [
          "boxing33"
        ]
      },
      "hit": {
        "color": "#edded5",
        "dur": 2.0,
        "ps": 29,
        "tex": [
          "ltnflu_06",
          "ring01",
          "flow01"
        ]
      },
      "cast": {
        "color": "#efd3e0",
        "dur": 2.0,
        "ps": 23,
        "tex": [
          "ray01",
          "ray04"
        ]
      },
      "basicHit": {
        "color": "#ecded5",
        "dur": 2.0,
        "ps": 14,
        "tex": [
          "flow01",
          "ltnflu_06",
          "ring01"
        ]
      },
      "basicCast": {
        "color": "#f1ced8",
        "dur": 2.0,
        "ps": 16,
        "tex": [
          "ray01",
          "ray04"
        ]
      },
      "buff:avemujica": {
        "color": "#eed9ea",
        "dur": 5.0,
        "ps": 7,
        "tex": [
          "amoris_01",
          "amoris_02",
          "amoris_18"
        ]
      },
      "hit:avemujica": {
        "color": "#e6e9ee",
        "dur": 5.0,
        "ps": 34,
        "tex": [
          "amoris_03",
          "amoris_05",
          "amoris_06"
        ]
      },
      "cast:avemujica": {
        "color": "#fffcf4",
        "dur": 5.2,
        "ps": 11,
        "tex": [
          "amoris_33",
          "amoris_01",
          "amoris_03"
        ]
      },
      "basicHit:avemujica": {
        "color": "#f5f4f7",
        "dur": 4.0,
        "ps": 11,
        "tex": [
          "amoris_03",
          "amoris_04",
          "amoris_05"
        ]
      },
      "basicCast:avemujica": {
        "color": "#ffffff",
        "dur": 4.1,
        "ps": 5,
        "tex": [
          "amoris_01",
          "amoris_03",
          "amoris_26"
        ]
      }
    }
  },
  "skchr_am_amoris_2": {
    "shape": "drum",
    "baseColor": "#ff7a50",
    "phases": {
      "buff": {
        "color": "#c4b1bb",
        "dur": 35.0,
        "ps": 9,
        "tex": [
          "dot03",
          "vvana_s2_flow05"
        ]
      },
      "hit": {
        "color": "#eee0d7",
        "dur": 2.0,
        "ps": 26,
        "tex": [
          "ltnflu_06",
          "ring01",
          "flow01"
        ]
      },
      "field": {
        "color": "#f0c1d2",
        "dur": 4.0,
        "ps": 5,
        "tex": [
          "range_01",
          "range_02",
          "range_03"
        ]
      },
      "cast": {
        "color": "#edd4e9",
        "dur": 2.1,
        "ps": 61,
        "tex": [
          "ray01",
          "ray02"
        ]
      },
      "basicHit": {
        "color": "#ecded5",
        "dur": 2.0,
        "ps": 14,
        "tex": [
          "flow01",
          "ltnflu_06",
          "ring01"
        ]
      },
      "basicCast": {
        "color": "#f1ced8",
        "dur": 2.0,
        "ps": 16,
        "tex": [
          "ray01",
          "ray04"
        ]
      },
      "buff:avemujica": {
        "color": "#eed9e9",
        "dur": 5.0,
        "ps": 8,
        "tex": [
          "amoris_01",
          "amoris_02",
          "amoris_18"
        ]
      },
      "hit:avemujica": {
        "color": "#e8e8ed",
        "dur": 5.0,
        "ps": 31,
        "tex": [
          "amoris_03",
          "amoris_05",
          "amoris_06"
        ]
      },
      "field:avemujica": {
        "color": "#f1e5f4",
        "dur": 5.0,
        "ps": 6,
        "tex": [
          "amoris_22",
          "amoris_31",
          "amoris_35"
        ]
      },
      "cast:avemujica": {
        "color": "#ffffff",
        "dur": 4.0,
        "ps": 74,
        "tex": [
          "amoris_01",
          "amoris_03",
          "amoris_26"
        ]
      },
      "basicHit:avemujica": {
        "color": "#f5f4f7",
        "dur": 4.0,
        "ps": 11,
        "tex": [
          "amoris_03",
          "amoris_04",
          "amoris_05"
        ]
      },
      "basicCast:avemujica": {
        "color": "#ffffff",
        "dur": 4.1,
        "ps": 5,
        "tex": [
          "amoris_01",
          "amoris_03",
          "amoris_26"
        ]
      }
    }
  },
  "skchr_am_timoris_1": {
    "shape": "string",
    "baseColor": "#76d6cf",
    "phases": {
      "hit": {
        "color": "#e5dff0",
        "dur": 2.0,
        "ps": 9,
        "tex": [
          "tmoris_02"
        ]
      },
      "field": {
        "color": "#ffffff",
        "dur": 5.0,
        "ps": 8,
        "tex": [
          "tmoris_11",
          "tmoris_12"
        ]
      },
      "cast": {
        "color": "#f6ebed",
        "dur": 10.0,
        "ps": 15,
        "tex": [
          "tmoris_02",
          "tmoris_04"
        ]
      },
      "basicHit": {
        "color": "#e2dded",
        "dur": 2.0,
        "ps": 8,
        "tex": [
          "tmoris_02"
        ]
      },
      "basicCast": {
        "color": "#f3e6e8",
        "dur": 10.0,
        "ps": 12,
        "tex": [
          "tmoris_02",
          "tmoris_04"
        ]
      },
      "hit:avemujica": {
        "color": "#d7dde4",
        "dur": 2.0,
        "ps": 56,
        "tex": [
          "tmoris_01_1",
          "tmoris_19",
          "tmoris_21"
        ]
      },
      "field:avemujica": {
        "color": "#dae2ed",
        "dur": 5.0,
        "ps": 20,
        "tex": [
          "tmoris_13_3",
          "tmoris_15_1",
          "tmoris_16_1"
        ]
      },
      "cast:avemujica": {
        "color": "#fafafa",
        "dur": 1.1,
        "ps": 6,
        "tex": [
          "tmoris_01_1",
          "tmoris_23_1",
          "tmoris_24_5"
        ]
      },
      "basicHit:avemujica": {
        "color": "#bdc9e3",
        "dur": 4.0,
        "ps": 13,
        "tex": [
          "tmoris_01_1",
          "tmoris_19",
          "tmoris_24_5"
        ]
      },
      "basicCast:avemujica": {
        "color": "#d9dcde",
        "dur": 1.56,
        "ps": 13,
        "tex": [
          "tmoris_13_3",
          "tmoris_22 2",
          "tmoris_23_1"
        ]
      }
    }
  },
  "skchr_am_timoris_2": {
    "shape": "string",
    "baseColor": "#76d6cf",
    "phases": {
      "buff": {
        "color": "#e9e3e4",
        "dur": 2.0,
        "ps": 5,
        "tex": []
      },
      "debuff": {
        "color": "#d9d9d9",
        "dur": 1.0,
        "ps": 2,
        "tex": []
      },
      "hit": {
        "color": "#e5dff0",
        "dur": 1.0,
        "ps": 9,
        "tex": [
          "tmoris_02"
        ]
      },
      "field": {
        "color": "#ffffff",
        "dur": 5.0,
        "ps": 10,
        "tex": [
          "tmoris_06",
          "tmoris_07",
          "tmoris_08"
        ]
      },
      "cast": {
        "color": "#f3e2e4",
        "dur": 1.0,
        "ps": 11,
        "tex": [
          "tmoris_02"
        ]
      },
      "basicHit": {
        "color": "#e2dded",
        "dur": 2.0,
        "ps": 8,
        "tex": [
          "tmoris_02"
        ]
      },
      "basicCast": {
        "color": "#f3e6e8",
        "dur": 10.0,
        "ps": 12,
        "tex": [
          "tmoris_02",
          "tmoris_04"
        ]
      },
      "buff:avemujica": {
        "color": "#94a7ca",
        "dur": 5.0,
        "ps": 5,
        "tex": [
          "tmoris_22 2"
        ]
      },
      "debuff:avemujica": {
        "color": "#697eb6",
        "dur": 5.0,
        "ps": 3,
        "tex": [
          "tmoris_20"
        ]
      },
      "hit:avemujica": {
        "color": "#edf1f5",
        "dur": 1.09,
        "ps": 14,
        "tex": [
          "tmoris_21",
          "tmoris_22",
          "tmoris_22 1"
        ]
      },
      "field:avemujica": {
        "color": "#d7e0ea",
        "dur": 5.0,
        "ps": 24,
        "tex": [
          "tmoris_15",
          "tmoris_16",
          "tmoris_16_1"
        ]
      },
      "cast:avemujica": {
        "color": "#d3d4df",
        "dur": 2.0,
        "ps": 9,
        "tex": [
          "tmoris_22 1",
          "tmoris_23",
          "tmoris_35"
        ]
      },
      "basicHit:avemujica": {
        "color": "#bdc9e3",
        "dur": 4.0,
        "ps": 13,
        "tex": [
          "tmoris_01_1",
          "tmoris_19",
          "tmoris_24_5"
        ]
      },
      "basicCast:avemujica": {
        "color": "#d9dcde",
        "dur": 1.56,
        "ps": 13,
        "tex": [
          "tmoris_13_3",
          "tmoris_22 2",
          "tmoris_23_1"
        ]
      }
    }
  },
  "skchr_am_oblivionis_1": {
    "shape": "moon",
    "baseColor": "#ab98ff",
    "phases": {
      "hit": {
        "color": "#f2eaf0",
        "dur": 2.0,
        "ps": 10,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1",
          "oblvns_skill3_05"
        ]
      },
      "cast": {
        "color": "#f0d7eb",
        "dur": 1.0,
        "ps": 11,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1"
        ]
      },
      "other": {
        "color": "#eddbe2",
        "dur": 1.0,
        "ps": 48,
        "tex": [
          "oblvns_01",
          "oblvns_skill2_03 1",
          "oblvns_skill3_04_02"
        ]
      },
      "basicHit": {
        "color": "#f2eaea",
        "dur": 2.0,
        "ps": 10,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1",
          "oblvns_skill3_05"
        ]
      },
      "basicCast": {
        "color": "#f2e5e5",
        "dur": 1.5,
        "ps": 8,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1"
        ]
      },
      "hit:avemujica": {
        "color": "#e0e1e2",
        "dur": 2.0,
        "ps": 14,
        "tex": [
          "char_oblvns_16",
          "char_oblvns_22",
          "char_oblvns_24"
        ]
      },
      "cast:avemujica": {
        "color": "#e6e4f6",
        "dur": 1.0,
        "ps": 13,
        "tex": [
          "char_oblvns_32",
          "char_oblvns_34",
          "char_oblvns_36"
        ]
      },
      "other:avemujica": {
        "color": "#e5e9f4",
        "dur": 10.0,
        "ps": 48,
        "tex": [
          "char_oblvns_22",
          "char_oblvns_64"
        ]
      },
      "basicHit:avemujica": {
        "color": "#d1d0df",
        "dur": 2.0,
        "ps": 17,
        "tex": [
          "char_oblvns_12",
          "char_oblvns_13",
          "char_oblvns_44"
        ]
      },
      "basicCast:avemujica": {
        "color": "#e5deea",
        "dur": 1.0,
        "ps": 13,
        "tex": [
          "char_oblvns_35",
          "char_oblvns_37",
          "char_oblvns_39"
        ]
      }
    }
  },
  "skchr_am_oblivionis_2": {
    "shape": "moon",
    "baseColor": "#ab98ff",
    "phases": {
      "buff": {
        "color": "#faf9fb",
        "dur": 5.0,
        "ps": 29,
        "tex": [
          "oblvns_skill2_01 2",
          "oblvns_skill2_03",
          "oblvns_skill2_03 1"
        ]
      },
      "hit": {
        "color": "#f4e8ef",
        "dur": 2.0,
        "ps": 22,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1",
          "oblvns_skill3_05"
        ]
      },
      "cast": {
        "color": "#f0d2df",
        "dur": 2.0,
        "ps": 27,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1"
        ]
      },
      "other": {
        "color": "#ebd6da",
        "dur": 1.0,
        "ps": 12,
        "tex": [
          "oblvns_01",
          "oblvns_skill3_04_02",
          "oblvns_skill2_03 1"
        ]
      },
      "basicHit": {
        "color": "#f2eaea",
        "dur": 2.0,
        "ps": 10,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1",
          "oblvns_skill3_05"
        ]
      },
      "basicCast": {
        "color": "#f2e5e5",
        "dur": 1.5,
        "ps": 8,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1"
        ]
      },
      "buff:avemujica": {
        "color": "#f8fafb",
        "dur": 5.0,
        "ps": 40,
        "tex": [
          "char_oblvns_28",
          "char_oblvns_30",
          "char_oblvns_47"
        ]
      },
      "hit:avemujica": {
        "color": "#dad8e2",
        "dur": 2.0,
        "ps": 37,
        "tex": [
          "char_oblvns_12",
          "char_oblvns_13",
          "char_oblvns_44"
        ]
      },
      "cast:avemujica": {
        "color": "#e0dbe1",
        "dur": 1.0,
        "ps": 32,
        "tex": [
          "char_oblvns_39",
          "char_oblvns_40",
          "char_oblvns_77"
        ]
      },
      "other:avemujica": {
        "color": "#e7ecf7",
        "dur": 10.0,
        "ps": 21,
        "tex": [
          "char_oblvns_64",
          "char_oblvns_21",
          "char_oblvns_79"
        ]
      },
      "basicHit:avemujica": {
        "color": "#d1d0df",
        "dur": 2.0,
        "ps": 17,
        "tex": [
          "char_oblvns_12",
          "char_oblvns_13",
          "char_oblvns_44"
        ]
      },
      "basicCast:avemujica": {
        "color": "#e5deea",
        "dur": 1.0,
        "ps": 13,
        "tex": [
          "char_oblvns_35",
          "char_oblvns_37",
          "char_oblvns_39"
        ]
      }
    }
  },
  "skchr_am_oblivionis_3": {
    "shape": "moon",
    "baseColor": "#ab98ff",
    "phases": {
      "buff": {
        "color": "#f6f0f9",
        "dur": 5.0,
        "ps": 10,
        "tex": [
          "oblvns_17",
          "oblvns_skill2_03",
          "oblvns_skill2_03 1"
        ]
      },
      "hit": {
        "color": "#f5e8eb",
        "dur": 2.0,
        "ps": 23,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1",
          "oblvns_skill3_05"
        ]
      },
      "field": {
        "color": "#ffffff",
        "dur": 5.0,
        "ps": 2,
        "tex": [
          "oblvns_skill2_03 1"
        ]
      },
      "cast": {
        "color": "#f0d2df",
        "dur": 2.0,
        "ps": 9,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1"
        ]
      },
      "other": {
        "color": "#ebd6da",
        "dur": 1.0,
        "ps": 12,
        "tex": [
          "oblvns_01",
          "oblvns_skill3_04_02",
          "oblvns_skill2_03 1"
        ]
      },
      "basicHit": {
        "color": "#f2eaea",
        "dur": 2.0,
        "ps": 10,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1",
          "oblvns_skill3_05"
        ]
      },
      "basicCast": {
        "color": "#f2e5e5",
        "dur": 1.5,
        "ps": 8,
        "tex": [
          "oblvns_skill3_04_02",
          "oblvns_skill3_04_02 1"
        ]
      },
      "buff:avemujica": {
        "color": "#edf1fc",
        "dur": 5.0,
        "ps": 26,
        "tex": [
          "char_oblvns_15",
          "char_oblvns_18",
          "char_oblvns_47"
        ]
      },
      "hit:avemujica": {
        "color": "#dadae2",
        "dur": 2.0,
        "ps": 42,
        "tex": [
          "char_oblvns_20",
          "char_oblvns_12",
          "char_oblvns_13"
        ]
      },
      "field:avemujica": {
        "color": "#f4f2fd",
        "dur": 5.0,
        "ps": 11,
        "tex": [
          "char_oblvns_10",
          "char_oblvns_27",
          "char_oblvns_29"
        ]
      },
      "cast:avemujica": {
        "color": "#e7e3f3",
        "dur": 1.5,
        "ps": 25,
        "tex": [
          "char_oblvns_32",
          "char_oblvns_34",
          "char_oblvns_35"
        ]
      },
      "other:avemujica": {
        "color": "#e1e7f6",
        "dur": 10.0,
        "ps": 15,
        "tex": [
          "char_oblvns_64",
          "char_oblvns_21",
          "char_oblvns_79"
        ]
      },
      "basicHit:avemujica": {
        "color": "#d1d0df",
        "dur": 2.0,
        "ps": 17,
        "tex": [
          "char_oblvns_12",
          "char_oblvns_13",
          "char_oblvns_44"
        ]
      },
      "basicCast:avemujica": {
        "color": "#e5deea",
        "dur": 1.0,
        "ps": 13,
        "tex": [
          "char_oblvns_35",
          "char_oblvns_37",
          "char_oblvns_39"
        ]
      }
    }
  },
  "skchr_mortis_1": {
    "shape": "blade",
    "baseColor": "#9dd7ab",
    "phases": {
      "buff": {
        "color": "#e6dcde",
        "dur": 2.0,
        "ps": 5,
        "tex": [
          "mortis_11",
          "mortis_12"
        ]
      },
      "hit": {
        "color": "#eddae5",
        "dur": 1.0,
        "ps": 9,
        "tex": []
      },
      "cast": {
        "color": "#f0dae5",
        "dur": 1.0,
        "ps": 11,
        "tex": []
      },
      "basicHit": {
        "color": "#e7cfdc",
        "dur": 1.0,
        "ps": 7,
        "tex": []
      },
      "basicCast": {
        "color": "#eed6e2",
        "dur": 1.0,
        "ps": 10,
        "tex": []
      },
      "buff:avemujica": {
        "color": "#dfe6e1",
        "dur": 2.0,
        "ps": 7,
        "tex": [
          "mortis_11",
          "mortis_12",
          "mortis_avemujica#1_02"
        ]
      },
      "hit:avemujica": {
        "color": "#e8f6f0",
        "dur": 2.0,
        "ps": 11,
        "tex": [
          "mortis_avemujica#1_03",
          "mortis_avemujica#1_18",
          "mortis_avemujica#1_20"
        ]
      },
      "cast:avemujica": {
        "color": "#edeae8",
        "dur": 1.1,
        "ps": 9,
        "tex": [
          "mortis_avemujica#1_03",
          "mortis_avemujica#1_18",
          "mortis_avemujica#1_20"
        ]
      },
      "basicHit:avemujica": {
        "color": "#e5f4ee",
        "dur": 2.0,
        "ps": 9,
        "tex": [
          "mortis_avemujica#1_03",
          "mortis_avemujica#1_21",
          "mortis_avemujica#1_22"
        ]
      },
      "basicCast:avemujica": {
        "color": "#f2e6eb",
        "dur": 1.1,
        "ps": 9,
        "tex": [
          "mortis_avemujica#1_03",
          "mortis_avemujica#1_18",
          "mortis_avemujica#1_20"
        ]
      }
    }
  },
  "skchr_mortis_2": {
    "shape": "blade",
    "baseColor": "#9dd7ab",
    "phases": {
      "buff": {
        "color": "#e3dbdd",
        "dur": 2.0,
        "ps": 11,
        "tex": [
          "mortis_10",
          "mortis_11",
          "mortis_12"
        ]
      },
      "hit": {
        "color": "#f2e2eb",
        "dur": 2.0,
        "ps": 20,
        "tex": [
          "mortis_08",
          "mortis_16"
        ]
      },
      "cast": {
        "color": "#f1dee7",
        "dur": 1.0,
        "ps": 12,
        "tex": [
          "mortis_08"
        ]
      },
      "basicHit": {
        "color": "#e7cfdc",
        "dur": 1.0,
        "ps": 7,
        "tex": []
      },
      "basicCast": {
        "color": "#eed6e2",
        "dur": 1.0,
        "ps": 10,
        "tex": []
      },
      "buff:avemujica": {
        "color": "#e8e9e9",
        "dur": 2.0,
        "ps": 11,
        "tex": [
          "mortis_avemujica#1_03",
          "mortis_11",
          "mortis_avemujica#1_02"
        ]
      },
      "hit:avemujica": {
        "color": "#f2ecf0",
        "dur": 2.0,
        "ps": 12,
        "tex": [
          "mortis_avemujica#1_03",
          "mortis_avemujica#1_18",
          "mortis_avemujica#1_19"
        ]
      },
      "cast:avemujica": {
        "color": "#f2ecf0",
        "dur": 1.12,
        "ps": 12,
        "tex": [
          "mortis_avemujica#1_03",
          "mortis_avemujica#1_18",
          "mortis_avemujica#1_20"
        ]
      },
      "basicHit:avemujica": {
        "color": "#e5f4ee",
        "dur": 2.0,
        "ps": 9,
        "tex": [
          "mortis_avemujica#1_03",
          "mortis_avemujica#1_21",
          "mortis_avemujica#1_22"
        ]
      },
      "basicCast:avemujica": {
        "color": "#f2e6eb",
        "dur": 1.1,
        "ps": 9,
        "tex": [
          "mortis_avemujica#1_03",
          "mortis_avemujica#1_18",
          "mortis_avemujica#1_20"
        ]
      }
    }
  },
  "skchr_makoto_1": {
    "shape": "harp",
    "baseColor": "#8edaff",
    "phases": {
      "buff": {
        "color": "#f0f0f0",
        "dur": 5.0,
        "ps": 15,
        "tex": [
          "makoto_10",
          "makoto_31",
          "makoto_32"
        ]
      },
      "heal": {
        "color": "#f4f2f5",
        "dur": 5.9,
        "ps": 15,
        "tex": [
          "makoto_32",
          "makoto_39",
          "makoto_40"
        ]
      },
      "hit": {
        "color": "#e6d5d3",
        "dur": 10.0,
        "ps": 14,
        "tex": [
          "logos_lizi",
          "makoto_61",
          "makoto_64"
        ]
      },
      "cast": {
        "color": "#edd2c8",
        "dur": 5.8,
        "ps": 32,
        "tex": [
          "makoto_85",
          "makoto_31",
          "makoto_89"
        ]
      },
      "other": {
        "color": "#ffffff",
        "dur": 5.0,
        "ps": 1,
        "tex": []
      },
      "basicHit": {
        "color": "#f8eeeb",
        "dur": 5.0,
        "ps": 10,
        "tex": []
      },
      "basicCast": {
        "color": "#dbeefa",
        "dur": 1.08,
        "ps": 4,
        "tex": []
      },
      "buff:p3r": {
        "color": "#ededf1",
        "dur": 5.0,
        "ps": 46,
        "tex": [
          "makoto_#_11",
          "makoto_#_12",
          "makoto_#_14"
        ]
      },
      "heal:p3r": {
        "color": "#f1ebf4",
        "dur": 6.0,
        "ps": 24,
        "tex": [
          "makoto_#_03",
          "makoto_#_11",
          "makoto_#_12"
        ]
      },
      "hit:p3r": {
        "color": "#f4eff7",
        "dur": 5.05,
        "ps": 15,
        "tex": [
          "makoto_#_01",
          "makoto_#_02",
          "makoto_#_26"
        ]
      },
      "cast:p3r": {
        "color": "#e3dce7",
        "dur": 5.8,
        "ps": 28,
        "tex": [
          "makoto_85",
          "makoto_89",
          "makoto_#_26"
        ]
      },
      "other:p3r": {
        "color": "#e2e7f9",
        "dur": 5.0,
        "ps": 7,
        "tex": [
          "makoto_#_20",
          "makoto_#_24",
          "makoto_#_26"
        ]
      },
      "basicHit:p3r": {
        "color": "#ece9ea",
        "dur": 5.05,
        "ps": 16,
        "tex": [
          "makoto_#_03",
          "makoto_#_04",
          "makoto_#_08"
        ]
      },
      "basicCast:p3r": {
        "color": "#f3ece9",
        "dur": 1.0,
        "ps": 7,
        "tex": [
          "makoto_#_19",
          "makoto_#_22",
          "makoto_#_23"
        ]
      }
    }
  },
  "skchr_makoto_2": {
    "shape": "harp",
    "baseColor": "#8edaff",
    "phases": {
      "buff": {
        "color": "#d3d5d9",
        "dur": 5.0,
        "ps": 24,
        "tex": [
          "makoto_10",
          "makoto_102",
          "makoto_104"
        ]
      },
      "hit": {
        "color": "#f1e7f0",
        "dur": 10.1,
        "ps": 40,
        "tex": [
          "makoto_57",
          "makoto_60",
          "makoto_68"
        ]
      },
      "field": {
        "color": "#dedae7",
        "dur": 5.0,
        "ps": 8,
        "tex": [
          "makoto_23",
          "makoto_87",
          "makoto_98"
        ]
      },
      "cast": {
        "color": "#e4dcf4",
        "dur": 5.7,
        "ps": 26,
        "tex": [
          "makoto_100",
          "makoto_98",
          "makoto_04"
        ]
      },
      "basicHit": {
        "color": "#f8eeeb",
        "dur": 5.0,
        "ps": 10,
        "tex": []
      },
      "basicCast": {
        "color": "#dbeefa",
        "dur": 1.08,
        "ps": 4,
        "tex": []
      },
      "buff:p3r": {
        "color": "#f1ecf0",
        "dur": 15.0,
        "ps": 41,
        "tex": [
          "makoto_#_11",
          "makoto_#_12",
          "makoto_#_13"
        ]
      },
      "hit:p3r": {
        "color": "#ede5eb",
        "dur": 5.0,
        "ps": 56,
        "tex": [
          "makoto_#_01",
          "makoto_#_02",
          "makoto_#_03"
        ]
      },
      "field:p3r": {
        "color": "#d8d6e0",
        "dur": 5.0,
        "ps": 9,
        "tex": [
          "makoto_#_01",
          "makoto_#_05",
          "makoto_#_10"
        ]
      },
      "cast:p3r": {
        "color": "#edeaf6",
        "dur": 5.8,
        "ps": 39,
        "tex": [
          "makoto_100",
          "makoto_98",
          "makoto_#_03"
        ]
      },
      "basicHit:p3r": {
        "color": "#ece9ea",
        "dur": 5.05,
        "ps": 16,
        "tex": [
          "makoto_#_03",
          "makoto_#_04",
          "makoto_#_08"
        ]
      },
      "basicCast:p3r": {
        "color": "#f3ece9",
        "dur": 1.0,
        "ps": 7,
        "tex": [
          "makoto_#_19",
          "makoto_#_22",
          "makoto_#_23"
        ]
      }
    }
  },
  "skchr_makoto_3": {
    "shape": "harp",
    "baseColor": "#8edaff",
    "phases": {
      "buff:p1": {
        "color": "#dbdee4",
        "dur": 5.0,
        "ps": 62,
        "tex": [
          "makoto_02",
          "makoto_10",
          "makoto_101"
        ]
      },
      "buff:p2": {
        "color": "#f0ebe6",
        "dur": 15.0,
        "ps": 36,
        "tex": [
          "makoto_01",
          "makoto_03",
          "makoto_07"
        ]
      },
      "hit:p1": {
        "color": "#eae8f0",
        "dur": 10.1,
        "ps": 38,
        "tex": [
          "makoto_55",
          "makoto_57",
          "makoto_60"
        ]
      },
      "field:p1": {
        "color": "#ffffff",
        "dur": 5.0,
        "ps": 2,
        "tex": [
          "makoto_98"
        ]
      },
      "field:p2": {
        "color": "#f2eae7",
        "dur": 5.0,
        "ps": 11,
        "tex": [
          "makoto_31",
          "makoto_43",
          "makoto_44"
        ]
      },
      "cast:p1": {
        "color": "#e1ebfa",
        "dur": 5.05,
        "ps": 21,
        "tex": [
          "makoto_85",
          "makoto_88",
          "makoto_100"
        ]
      },
      "cast:p2": {
        "color": "#ebdfe3",
        "dur": 3.0,
        "ps": 5,
        "tex": [
          "makoto_97",
          "makoto_99"
        ]
      },
      "debuff:p1": {
        "color": "#fafdff",
        "dur": 2.05,
        "ps": 5,
        "tex": [
          "makoto_110",
          "makoto_111"
        ]
      },
      "heal:p2": {
        "color": "#f6f3f7",
        "dur": 5.9,
        "ps": 33,
        "tex": [
          "makoto_32",
          "makoto_39",
          "makoto_40"
        ]
      },
      "basicHit": {
        "color": "#f8eeeb",
        "dur": 5.0,
        "ps": 10,
        "tex": []
      },
      "basicCast": {
        "color": "#dbeefa",
        "dur": 1.08,
        "ps": 4,
        "tex": []
      },
      "buff:p1:p3r": {
        "color": "#e5e5ef",
        "dur": 15.0,
        "ps": 54,
        "tex": [
          "makoto_#_01",
          "makoto_#_05",
          "makoto_#_08"
        ]
      },
      "buff:p2:p3r": {
        "color": "#f5ebee",
        "dur": 5.0,
        "ps": 48,
        "tex": [
          "makoto_#_08",
          "makoto_#_11",
          "makoto_#_12"
        ]
      },
      "hit:p1:p3r": {
        "color": "#eee4ea",
        "dur": 5.05,
        "ps": 51,
        "tex": [
          "makoto_#_02",
          "makoto_#_03",
          "makoto_#_08"
        ]
      },
      "field:p1:p3r": {
        "color": "#ffffff",
        "dur": 5.0,
        "ps": 2,
        "tex": [
          "makoto_98"
        ]
      },
      "field:p2:p3r": {
        "color": "#e3dae4",
        "dur": 5.0,
        "ps": 16,
        "tex": [
          "makoto_#_01",
          "makoto_#_05",
          "makoto_#_10"
        ]
      },
      "cast:p1:p3r": {
        "color": "#e0e7f9",
        "dur": 5.05,
        "ps": 21,
        "tex": [
          "makoto_85",
          "makoto_88",
          "makoto_100"
        ]
      },
      "cast:p2:p3r": {
        "color": "#d4e1f2",
        "dur": 3.0,
        "ps": 5,
        "tex": [
          "makoto_100",
          "makoto_97"
        ]
      },
      "debuff:p1:p3r": {
        "color": "#fafdff",
        "dur": 2.05,
        "ps": 5,
        "tex": [
          "makoto_110",
          "makoto_111"
        ]
      },
      "heal:p2:p3r": {
        "color": "#f2eaf1",
        "dur": 6.0,
        "ps": 60,
        "tex": [
          "makoto_#_03",
          "makoto_#_11",
          "makoto_#_12"
        ]
      },
      "basicHit:p3r": {
        "color": "#ece9ea",
        "dur": 5.05,
        "ps": 16,
        "tex": [
          "makoto_#_03",
          "makoto_#_04",
          "makoto_#_08"
        ]
      },
      "basicCast:p3r": {
        "color": "#f3ece9",
        "dur": 1.0,
        "ps": 7,
        "tex": [
          "makoto_#_19",
          "makoto_#_22",
          "makoto_#_23"
        ]
      }
    }
  }
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d) => (Number.isFinite(v) ? v : d);

// Real effect length is 1-10 s (skill wind-up included); the board budget wants a readable burst.
const span = (dur, scale) => clamp(dur * 0.18 * scale, 0.22, 0.95);
const tint = (hex) => parseInt(hex.slice(1), 16);

// The first four workshop character IDs differ from the source catalog IDs.
const skillPrefixes = {
  char_4184_dolris: 'am_doloris', char_3001_doloris: 'am_doloris',
  char_4185_amoris: 'am_amoris', char_3002_amoris: 'am_amoris',
  char_4186_tmoris: 'am_timoris', char_3003_timoris: 'am_timoris',
  char_4182_oblvns: 'am_oblivionis', char_3004_oblivionis: 'am_oblivionis',
  char_4183_mortis: 'mortis', char_4217_makoto: 'makoto',
};

export function packSkill(view, lookup) {
  const info = view?.info;
  const owner = [info?.diy?.charId, info?.spine, info?.defId].find(id => Object.hasOwn(skillPrefixes, id));
  if (!owner) return null;
  const rec = lookup(info);
  const index = info.diy?.skillIndex ?? view.skillIndex ?? info.skillIndex;
  const id = rec?.skills?.find(s => s.index === index)?.skillId ?? rec?.skill?.skillId;
  if (id && Object.hasOwn(PRTS, id)) return id;
  const match = /^skchr_(dolris|amoris|tmoris|oblvns|mortis|makoto)_([123])$/.exec(id || '');
  const alias = match && 'skchr_' + skillPrefixes[owner] + '_' + match[2];
  return alias && Object.hasOwn(PRTS, alias) ? alias : null;
}

function skinVariant(id) {
  if (typeof id !== 'string') return null;
  if (id === 'p3r' || id === 'avemujica') return id;
  return /(?:@|_)(p3r|avemujica)[#_]1$/i.exec(id)?.[1].toLowerCase() ?? null;
}

export function prtsCue(skill, phase = 'cast', mask = null, skin = null) {
  // S2's second segment uses the S1 Orpheus rig. S3 has its own P2.
  const rec = PRTS[skill === 'skchr_makoto_2' && mask === 'orpheus' ? 'skchr_makoto_1' : skill];
  if (!rec) return null;
  const persona = skill === 'skchr_makoto_3' && !phase.startsWith('basic')
    ? (mask === 'orpheus' || (!mask && phase === 'heal') ? ':p2' : ':p1') : '';
  const variant = skinVariant(skin);
  const fallback = {cast: 'buff', hit: 'basicHit', basicHit: 'basicCast'};
  let cue;
  for (let timing = phase; timing; timing = fallback[timing]) {
    const key = timing + (timing.startsWith('basic') ? '' : persona);
    cue = (variant && rec.phases[key + ':' + variant]) || rec.phases[key];
    if (cue) break;
  }
  if (!cue) return null;
  const shape = skill.startsWith('skchr_makoto_') && (mask === 'thanatos' ||
    (mask !== 'orpheus' && skill !== 'skchr_makoto_1' && phase !== 'heal')) ? 'chain' : rec.shape;
  return { ...cue, shape };
}

export function drawPackFx(fx, skill, at, { cast = false, heal = false, enhanced = true, mask = null, src = null,
  skin = null, phase = null, weakness = false } = {}) {
  const appearance = skin ?? at?.info?.skin;
  const timing = phase ?? (heal ? 'heal' : cast ? 'cast' : enhanced ? 'hit' : 'basicHit');
  let cue = prtsCue(skill, timing, mask, appearance);
  // A borrowed heal (equipment or another kit) has no authored healing cue.
  if (!cue && heal && Object.hasOwn(PRTS, skill)) cue = { color: '#8cf5b6', shape: 'harp', dur: 1.2 };
  if (!cue || !Number.isFinite(at?.x) || !Number.isFinite(at.y)) return false;
  const color = tint(cue.color);
  const shape = cue.shape;
  const life = span(num(cue.dur, 1.2), cast ? 1 : 0.62);
  const z = (at.z || 0) + (at.hover || 0);
  const p = fx.ctx.cam().project(at.x, at.y, z + 0.52);
  const x = p.x, y = p.y, size = p.s;
  const scale = size / 128 * (cast ? 1.15 : enhanced ? 0.72 : 0.42);
  const rate = fx._ts();
  if (!cast && enhanced && src != null && (shape === 'string' || shape === 'harp')) {
    const from = fx._viewOf(src);
    if (from && Math.hypot(from.x - at.x, from.y - at.y) > 0.35)
      fx.streak(from.x, from.y, at.x, at.y, z + 0.45, color, life * 0.36 / rate);
  }
  const mark = (tex, dx, dy, angle, wide, tall, lifeScale, lift = 0) =>
    fx.particle(tex, x + dx * size, y + dy * size, {
      tint: color, rot: angle, sx: wide / tall, s0: scale * tall, s1: scale * tall * 1.32,
      life: life * lifeScale / rate, vy: -lift * size * rate, a0: 0.95, a1: 0,
    });
  if (cast || shape === 'drum' || weakness) {
    const accent = cast ? prtsCue(skill, 'field', mask, appearance) ?? prtsCue(skill, 'buff', mask, appearance)
      : weakness ? prtsCue(skill, 'debuff', mask, appearance) : null;
    fx.ring(at.x, at.y, z, 0.07, cast ? 0.91 : 0.48, accent ? tint(accent.color) : color,
      (accent ? span(accent.dur, 0.8) : life) / rate,
      shape === 'chain' ? 'hex' : 'shock');
  }
  switch (shape) {
    case 'chorus': case 'harp':
      for (let i = -1; i <= 1; i++) mark('spark', i * 0.12, Math.abs(i) * 0.08, -0.22, 0.28, 1, 1, 0.34);
      break;
    case 'string':
      for (let i = -1; i <= 1; i++) mark('slash', i * 0.075, i * 0.07, 0.9, 0.32, 1, 0.72);
      break;
    case 'moon':
      mark('slash', -0.06, 0, -1.05, 0.58, 1.24, 0.9);
      mark('flare', 0.09, -0.13, 0.35, 0.52, 0.52, 0.66);
      break;
    case 'blade':
      mark('slash', 0, 0, -0.75, 0.5, 1.22, 0.72);
      if (enhanced) mark('slash', 0.03, 0, 0.85, 0.38, 1.05, 0.56);
      break;
    case 'chain':
      for (let i = -1; i <= 1; i++) mark('hex', i * 0.12, -i * 0.13, 0.7, 0.36, 0.55, 0.8);
      break;
    case 'drum':
      mark('flare', 0, 0, 0.15, 0.94, 0.65, 0.56);
      break;
  }
  return true;
}
