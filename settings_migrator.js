"use strict";

const DefaultSettings = {
    "enabled": true,
    "icon": true,                        // show the skill icon
    "name": true,                        // show the skill name ("Flatten Reset" instead of "Reset")
    "show_system_reset_message": false,  // keep the game's own reset message too
    "style": "dungeon",                  // "dungeon" (dungeon message) or "notice" (TAKE NOTICE)
    "dungeonType": 10,
    "dungeonTypes": [10, 20, 31, 42],    // types that "skillresets type" switches through
    "reset_font_color": "#FF4500",
    "sound": false,
    "soundId": 3028
};

// keeps saved values of known options, adds new ones, drops options that no longer exist (e.g. resetStyle)
module.exports = function MigrateSettings(from_ver, to_ver, settings) {
    const out = {};
    for (const key of Object.keys(DefaultSettings)) {
        const saved = settings && settings[key];
        const def = DefaultSettings[key];
        if (Array.isArray(def)) out[key] = (Array.isArray(saved) ? saved.filter(n => Number.isInteger(n)) : def).slice();
        else out[key] = saved !== undefined && typeof saved === typeof def ? saved : def;
    }
    if (typeof from_ver === "number" && from_ver < 7) out.style = "dungeon";
    return out;
};
