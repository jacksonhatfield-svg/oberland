// The living valley: people, animals, birds and paragliders. Bodies come from public/life, built by tools/build_life.mjs.
import { Stage, loadLife } from './life/stage.js';
import { People, PEOPLE_LIMIT } from './life/people.js';
import { Skiers, SKIER_LIMIT } from './life/skiers.js';
import { Herds, HERD_LIMIT } from './life/herds.js';
import { Birds, Flyers, AIR_LIMIT } from './life/air.js';
import { shared } from './lighting.js';

export { loadLife };
export class Life {
  constructor(scene, world, data, game) {
    this.world = world; this.game = game; world.life = this; const S = (this.stage = new Stage(scene));
    this.people = new People(S, world); this.skiers = new Skiers(S, world, this.people.far); this.herds = new Herds(S, world); this.birds = new Birds(S, world); this.flyers = new Flyers(S, world);
    /** Where living things can be heard: { kind, pos, level }, level 0 to 1 by distance. */
    this.sources = [this.people.talk, this.birds.calls]; const crowd = world.crowd || []; this.people.settle(crowd); this.setQuality(null, game.qualityName);
    S.open((head) => { this.people.open(head); this.skiers.open(head); this.herds.open(head); this.birds.open(head, crowd); this.flyers.open(head); this.sources.push(...this.herds.sources); });
    world.events.on('spawn', () => { this.skiers.fresh = this.birds.fresh = true; }); world.events.on('cheers', () => this.people.cheer(game.player));
  }
  update(dt, time, view, camera) {
    const S = this.stage; if (!S.ready) return; const night = shared.uNight.value; S.begin(camera); if (this.world.lamps) S.uniforms.uLamp.value = this.world.lamps;
    this.skiers.onRun = !!this.game.run?.on; this.skiers.update(dt, time, view); this.people.update(dt, time, view, night); this.skiers.shadows();
    this.herds.update(dt, time, view); this.birds.update(dt, time, view, night); this.flyers.update(dt, time, view, night, this.game.weather?.kind); S.end();
  }
  setQuality(q, name = this.game.qualityName) {
    this.people.limit = PEOPLE_LIMIT[name]; this.skiers.count = SKIER_LIMIT[name]; Object.assign(this.herds, HERD_LIMIT[name]); const a = AIR_LIMIT[name]; this.birds.count = a.birds; this.flyers.count = a.gliders; this.flyers.reach = a.reach;
  }
}
