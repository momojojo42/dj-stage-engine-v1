export const ASSETS = {
  models: {
    heroDj: './assets/models/randomjo_dj_hero.glb',
    stageCrewKit: './assets/models/stage_crew_kit.glb',
    crowdHeroKit: './assets/models/crowd_hero_kit.glb',
    heroFansKit: './assets/models/hero_fans_kit.glb',
    ep08CatChef: './assets/models/ep08_cat_chef.glb',
    ep08Marshmallow: './assets/models/ep08_marshmallow.glb',
    ep08Croissant: './assets/models/ep08_croissant.glb'
  },
  plates: {
    ep07: './assets/plates/ep07_led_plate.png',
    ep08: './assets/plates/ep08_led_plate.png',
    coasterBackdrop: './assets/plates/coaster_gouache_backdrop.png'
  },
  videos: {
    ep07Acts: [
      './assets/videos/ep07_scene1_signals.mp4',
      './assets/videos/ep07_scene2_behind_glass.mp4',
      './assets/videos/ep07_scene3_teaming_up.mp4',
      './assets/videos/ep07_scene4_breaking_free.mp4',
      './assets/videos/ep07_scene5_fingertip_union.mp4',
      './assets/videos/ep07_scene6_horizon_loop.mp4'
    ] as readonly string[]
  },
  audio: {
    demoMix: './assets/audio/demo_mix.mp3'
  },
  cues: {
    cueSheet: './assets/cues/cue_sheet.json'
  }
} as const;
