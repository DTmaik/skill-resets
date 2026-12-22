"use strict";
// Skill Resets: shows a message with the skill icon whenever a skill's cooldown is reset.
const path = require("path");
const SKILLS = require("./skills.json");

exports.NetworkMod = function SkillResets(mod) {
	const WARN_TIMEOUT = 15; // ms, the same reset is not shown twice within this time
	const NOTICE = 21;
	const DUNGEON = { unk1: 0, unk2: 64, unk3: 100 };
	let lastReset = { time: 0, skill: null };
	let skills = {};         // skill id (and skill group) -> { name, icon } for the current class
	const X64 = (mod.majorPatchVersion || 0) >= 100;

	if (!X64) {
		try {
			mod.dispatch.addDefinition("S_QUEST_EVENT_MESSAGE", 1, path.join(__dirname, "defs", "S_QUEST_EVENT_MESSAGE.1.def"), true);
		} catch (e) {
			mod.warn("Could not load S_QUEST_EVENT_MESSAGE.1.def, using the notice style.");
		}
	}

	const group = skill => Math.floor(skill / 10000);
	const find = skill => skills[skill] || skills[`g${group(skill)}`] || null;

	function add(id, name, icon) {
		const old = skills[id] || {};
		const entry = { name: name || old.name || "", icon: icon || old.icon || "" };
		skills[id] = entry;
		if (!skills[`g${group(id)}`]) skills[`g${group(id)}`] = entry;
	}

	function loadSkills() {
		skills = {};
		const cls = String(mod.game.me.class || "");
		for (const [id, [name, icon]] of Object.entries(SKILLS[cls.toLowerCase()] || {})) add(Number(id), name, icon);

		if (typeof mod.queryData !== "function") return;
		mod.queryData("/SkillIconData/Icon@class=?/", [cls], true, false, ["skillId", "iconName"]).then(res => {
			for (const { attributes: a } of res || []) if (!skills[a.skillId]) add(a.skillId, "", a.iconName);
		}).catch(() => {});
	}
	mod.game.on("enter_game", loadSkills);
	if (mod.game.isIngame) loadSkills(); // reloaded while logged in

	function send(message, style, values) {
		if (style === "dungeon") {
			try {
				const type = values && values.type !== undefined ? values.type : mod.settings.dungeonType;
				return X64
					? mod.send("S_DUNGEON_EVENT_MESSAGE", 2, { type, chat: false, channel: 27, message })
					: mod.send("S_QUEST_EVENT_MESSAGE", 1, Object.assign({ type: mod.settings.dungeonType }, DUNGEON, values, { message }));
			} catch (e) { /* definition missing -> notice */ }
		}
		if (X64) mod.send("S_CHAT", 4, { channel: NOTICE, gameId: 0n, playerId: 0, serverId: 0, isWorldEventTarget: false, gm: false, founder: false, name: "", message });
		else mod.send("S_CHAT", 2, { channel: NOTICE, authorID: 0n, unk1: 0, gm: 0, founder: 0, authorName: "", message });
	}

	function resetText(skill) {
		const s = find(skill) || {};
		const img = mod.settings.icon && s.icon ? `<img src="img://__${s.icon}" width="48" height="48" vspace="-20"/>` : "";
		const text = mod.settings.name && s.name ? `${s.name} Reset` : "Reset";
		return `${img}<font size="24" color="${mod.settings.reset_font_color}">${img ? "&nbsp;" : ""}${text}</font>`;
	}

	function show(skill, style = mod.settings.style, values) {
		send(resetText(skill), style, values);
		if (mod.settings.sound) mod.send("S_PLAY_SOUND", 1, { SoundID: mod.settings.soundId });
	}

	// type 6 = skill cooldown reset (from a glyph / passive)
	mod.hook("S_CREST_MESSAGE", 2, ({ type, skill }) => {
		if (type !== 6 || !mod.settings.enabled) return;
		const now = Date.now();
		if (lastReset.skill !== skill || now - lastReset.time > WARN_TIMEOUT) show(skill);
		lastReset = { time: now, skill };
		if (!mod.settings.show_system_reset_message) return false;
	});

	// ---------- command: skillresets ----------
	const say = text => mod.command.message(`<font color="#FFFFFF">${text}</font>`);
	const onOff = v => (v ? "ON" : "OFF");
	const TOGGLES = {
		icon: ["icon", "Skill icon"],
		name: ["name", "Skill name"],
		sound: ["sound", "Sound"],
		system: ["show_system_reset_message", "Game's own reset message"]
	};
	// a skill of your class with name and icon, like a real reset
	const testSkill = () => Number(Object.keys(skills).find(k => /^\d+$/.test(k) && skills[k].icon && skills[k].name) || 0);

	mod.command.add(["skillresets", "skillreset", "resets"], (arg, ...vals) => {
		arg = (arg || "").toLowerCase();
		const val = vals[0];
		if (arg === "" || arg === "on" || arg === "off") {
			mod.settings.enabled = arg === "on" ? true : arg === "off" ? false : !mod.settings.enabled;
			return say(`Skill Resets ${onOff(mod.settings.enabled)}`);
		}
		if (TOGGLES[arg]) {
			const [key, label] = TOGGLES[arg];
			mod.settings[key] = !mod.settings[key];
			return say(`${label}: ${onOff(mod.settings[key])}`);
		}
		if (arg === "style") {
			mod.settings.style = mod.settings.style === "dungeon" ? "notice" : "dungeon";
			return say(`Style: ${mod.settings.style}${mod.settings.style === "dungeon" ? " (dungeon message)" : " (TAKE NOTICE)"}`);
		}
		// skillresets type      -> next type from the list (dungeonTypes in config.json), with a preview
		// skillresets type [n]  -> any type
		if (arg === "type") {
			const list = mod.settings.dungeonTypes.length ? mod.settings.dungeonTypes : [10];
			const next = list[(list.indexOf(mod.settings.dungeonType) + 1) % list.length];
			mod.settings.dungeonType = /^\d+$/.test(val || "") ? Number(val) : next;
			say(`Dungeon message type: ${mod.settings.dungeonType} (list: ${list.join(", ")})`);
			return show(testSkill(), "dungeon");
		}
		if (arg === "types") return say(`Types for 'skillresets type': ${mod.settings.dungeonTypes.join(", ")} (now ${mod.settings.dungeonType}). Change the list in config.json (dungeonTypes).`);
		if (arg === "color" && /^#[0-9a-f]{6}$/i.test(val || "")) {
			mod.settings.reset_font_color = val.toUpperCase();
			return say(`Color set to ${mod.settings.reset_font_color}`);
		}
		if (arg === "soundid" && /^\d+$/.test(val || "")) {
			mod.settings.soundId = Number(val);
			return say(`Sound id set to ${val}`);
		}
		if (arg === "test") return show(testSkill());
		if (arg === "try") {
			const [type, unk2, unk3] = vals.map(v => parseInt(v, 10));
			const values = {};
			if (!isNaN(type)) values.type = type;
			if (!isNaN(unk2)) values.unk2 = unk2;
			if (!isNaN(unk3)) values.unk3 = unk3;
			const used = Object.assign({ type: mod.settings.dungeonType }, DUNGEON, values);
			say(X64 ? `Dungeon message test: type ${used.type}` : `Dungeon message test: type ${used.type}, unk2 ${used.unk2}, unk3 ${used.unk3}`);
			return show(testSkill(), "dungeon", values);
		}
		[
			`skillresets - on/off (now ${onOff(mod.settings.enabled)})`,
			`skillresets icon | name | sound | system - show the skill icon / skill name / play a sound / keep the game's own message`,
			`skillresets style - dungeon message or notice (TAKE NOTICE) (now ${mod.settings.style})`,
			`skillresets type - next look of the dungeon message with preview, type [n] for any number, types for the list (now ${mod.settings.dungeonType})`,
			`skillresets test | try [type] [unk2] [unk3] - test message in your style / once as dungeon message`,
			`skillresets color #RRGGBB | soundid [id]`
		].forEach(say);
	});

	this.destructor = () => {
		mod.game.off("enter_game", loadSkills);
		mod.command.remove(["skillresets", "skillreset", "resets"]);
	};
};
