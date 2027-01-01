--!strict
-- The OpenCode list in Tern's sidebar. LitOpenCode's screen plugin keeps one small file per pane; this half reads those
-- files once a second and shows the ones whose pane is in this window. It asks OpenCode nothing and changes no setting.

local rows = require("./rows")

-- The home folder as Node names it for the writer.
local HOME = tern.getenv(if tern.runtime.os == "windows" then "USERPROFILE" else "HOME") or ""
local FOLDER = HOME .. "/.litopencode/tern"
local MOST_BYTES = 4096
local LOOK_MS = 1000
local RETRY_MS = 60 * 1000

-- Tern's store raises when its file cannot be read or written. Marks and folding are then not kept, and the list goes on.
local function store(how: string, key: string, value: any?): any
	local ok, found = pcall(tern.kv[how], key, value)
	return if ok then found else nil
end

local shown: string? = nil -- the model on the screen
local folded = store("get", "folded") == true
local closed = false -- by the user, or after a drawing failure
local retried = false

local function file(pane: number): string
	return FOLDER .. "/" .. pane .. ".json"
end

local function read(pane: number): any
	local ok, record = pcall(function()
		return tern.json.decode(tern.fs.read(file(pane), MOST_BYTES))
	end)
	return if ok then record else nil
end

local function written(): { number }
	local ok, names = pcall(tern.fs.list, FOLDER)
	local panes = {}
	for _, name in if ok then names else {} do
		local pane = tonumber(string.match(name, "^(%d+)%.json$"))
		if pane then
			table.insert(panes, pane)
		end
	end
	return panes
end

local function marks(): { [string]: number }
	local kept = store("get", "seen")
	return if type(kept) == "table" then kept else {}
end

local function collect(cx: any): { rows.Row }
	local found = {}
	local panes = written()
	if #panes == 0 then
		return found
	end
	local open = {}
	for _, info in cx.session:panes() do
		open[info.pane] = info
	end
	local now, front = os.time(), cx.session:focused()
	local tab = if front then cx.session:tab_of(front) else nil
	local seen, moved = marks(), false
	for _, pane in panes do
		local info, record = open[pane], read(pane)
		if not rows.valid(record, now) then
			-- A fresh file this version cannot read is a newer LitOpenCode's, so only an old one goes.
			if rows.old(record, now) then
				pcall(tern.fs.remove, file(pane))
			end
		elseif info and (info.exited or (info.at_prompt and info.running == nil and info.kind ~= "agent")) then
			-- Back at the shell: OpenCode is gone, however it ended. A window that was only suspended writes its file again.
			-- OpenCode's cursor in its input is `at_prompt` to Tern as well, and an agent block names no running command.
			pcall(tern.fs.remove, file(pane))
		elseif info then
			local key = tostring(pane)
			local ended = record.state == "done" or record.state == "failed"
			if ended and tab and cx.session:tab_of(pane) == tab and seen[key] ~= record.since then
				seen[key], moved = record.since, true
			end
			table.insert(found, rows.row(info, record, seen[key], pane == front, now))
		end
	end
	if moved then
		store("set", "seen", seen)
	end
	return rows.sort(found)
end

-- The user's terminal font as a style value, or nil for Tern's own.
local function font(cx: any): string?
	local ok, value = pcall(function()
		return cx.settings:get("font_family")
	end)
	local list = {}
	for _, entry in if not ok then {} elseif type(value) == "table" then value else { value } do
		for part in string.gmatch(if type(entry) == "string" then entry else "", "[^,]+") do
			local plain = string.match(string.gsub(part, "[^%w%s%-_%.\128-\255]", ""), "^%s*(.-)%s*$")
			if plain and plain ~= "" then
				table.insert(list, '"' .. plain .. '"')
			end
		end
	end
	return if #list > 0 then table.concat(list, ", ") else nil
end

local draw

local function heard(ev: any, cx: any)
	if ev.ev == "go" then
		local pane = tonumber(ev.value)
		if pane and cx.session:pane(pane) then
			cx.layout:focus(pane)
		end
	elseif ev.ev == "fold" then
		folded = not folded
		store("set", "folded", folded)
	end
	pcall(draw, cx)
end

local function gone(reason: string)
	shown, closed = nil, true
	if reason ~= "dismissed" and not retried then
		retried = true
		tern.timer(RETRY_MS, function()
			closed = false
		end)
	end
end

function draw(cx: any)
	local found = collect(cx)
	if #found == 0 or closed then
		if shown then
			shown = nil
			tern.ui.unmount("list")
		end
		return
	end
	local model = { rows = found, sum = rows.sum(found), asks = found[1].state == "waiting", folded = folded, font = font(cx) }
	local text = tern.json.encode(model)
	if text == shown then
		return
	end
	local first = shown == nil
	shown = text
	if first then
		tern.ui.mount("list", { ui = "list", slot = "sidebar.panel", model = model, event = heard, closed = gone })
	else
		tern.ui.update("list", model)
	end
end

tern.command({
	id = "next",
	title = "Next OpenCode chat that needs me",
	icon = "sparkle",
	run = function(cx)
		local pane = rows.next(collect(cx))
		if pane then
			cx.layout:focus(pane)
			pcall(draw, cx)
		else
			cx:toast("info", "No other OpenCode chat needs you")
		end
	end,
})

tern.on("pane_closed", function(ev)
	pcall(tern.fs.remove, file(ev.pane))
	local seen = marks()
	if seen[tostring(ev.pane)] then
		seen[tostring(ev.pane)] = nil
		store("set", "seen", seen)
	end
end)

tern.on("focus", function(_, cx)
	pcall(draw, cx)
end)

local function look(cx: any)
	pcall(draw, cx)
	tern.timer(LOOK_MS, look)
end
tern.timer(0, look)
