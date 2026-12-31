--!strict
-- Turns the files of the OpenCode windows into the rows of the list. Plain functions; nothing here touches Tern.

export type Row = {
	pane: number,
	state: string,
	name: string,
	line: string?,
	stuck: string?,
	time: string?,
	context: string?,
	here: boolean,
	since: number,
}

local M = {}

local PLACE = { waiting = 1, failed = 2, done = 3, working = 4, idle = 5 }
local DAY = 24 * 3600
local HELPER_LIMIT = 2 * 3600 -- a helper whose end was never heard
local CONTEXT_FULL = 75 -- where the status card in OpenCode warns too

local function word(value: any): string?
	return if type(value) == "string" and value ~= "" then value else nil
end

-- Written more than a day ago. Times in the file are milliseconds.
function M.old(record: any, now: number): boolean
	return type(record) == "table" and type(record.at) == "number" and now - record.at / 1000 >= DAY
end

-- A record this version can show: known fields, written within a day.
function M.valid(record: any, now: number): boolean
	return type(record) == "table"
		and record.v == 1
		and PLACE[record.state] ~= nil
		and type(record.since) == "number"
		and type(record.at) == "number"
		and not M.old(record, now)
end

local function ago(seconds: number): string
	if seconds < 60 then
		return "now"
	elseif seconds < 3600 then
		return (seconds // 60) .. "m"
	elseif seconds < DAY then
		return (seconds // 3600) .. "h"
	end
	return (seconds // DAY) .. "d"
end

-- The pane's title without OpenCode's mark. A title that only names the program, or the shell's own, says nothing.
local function name(info: any, record: any): string
	local title = string.gsub(word(info.title) or "", "^OC | ", "")
	local command = if type(info.running) == "table" then word(info.running.line) else nil
	local plain = string.lower(title)
	if title == "" or plain == "opencode" or plain == "opencode2" or title == info.program or title == command then
		return word(record.name) or "OpenCode"
	end
	return title
end

local function facts(record: any, now: number): string?
	local parts = {}
	for _, value in { word(record.discipline) or "", word(record.stage) or "" } do
		if value ~= "" and value ~= parts[1] then
			table.insert(parts, value)
		end
	end
	if type(record.done) == "number" and type(record.total) == "number" and record.total > 0 then
		table.insert(parts, record.done .. "/" .. record.total)
	end
	local helpers = 0
	for _, helper in if type(record.helpers) == "table" then record.helpers else {} do
		if type(helper) == "table" and type(helper.since) == "number" and now - helper.since / 1000 < HELPER_LIMIT then
			helpers += 1
		end
	end
	if helpers > 0 and record.state == "working" then
		table.insert(parts, helpers .. (if helpers == 1 then " helper" else " helpers"))
	end
	return if #parts > 0 then table.concat(parts, " · ") else nil
end

-- `seen` is the `since` of the finished turn the user has already looked at.
function M.row(info: any, record: any, seen: any, here: boolean, now: number): Row
	local state = record.state
	if (state == "done" or state == "failed") and seen == record.since then
		state = "idle"
	end
	local question = if state == "waiting" then word(record.question) else nil
	local blocked = type(record.done) == "number" and type(record.total) == "number" and type(record.blocked) == "number" and record.blocked > 0
	local full = type(record.context) == "number" and record.context >= CONTEXT_FULL
	return {
		pane = info.pane,
		state = state,
		name = name(info, record),
		line = question or facts(record, now),
		stuck = if blocked and not question then "· " .. record.blocked .. " blocked" else nil, -- rows of the plan
		time = if state == "idle" then nil else ago(math.max(0, now - record.since / 1000)),
		context = if full then record.context .. "%" else nil,
		here = here,
		since = record.since,
	}
end

function M.sort(rows: { Row }): { Row }
	table.sort(rows, function(a, b)
		if PLACE[a.state] ~= PLACE[b.state] then
			return PLACE[a.state] < PLACE[b.state]
		elseif a.since ~= b.since and a.state ~= "idle" then
			return a.since < b.since
		end
		return a.pane < b.pane
	end)
	return rows
end

-- The chat below the one in front that needs the user, round and round.
function M.next(rows: { Row }): number?
	local front = 0
	for place, row in rows do
		front = if row.here then place else front
	end
	for step = 1, #rows do
		local row = rows[(front + step - 1) % #rows + 1]
		if PLACE[row.state] <= PLACE.done and not row.here then
			return row.pane
		end
	end
	return nil
end

function M.sum(rows: { Row }): string
	local asks, works = 0, 0
	for _, row in rows do
		asks += if row.state == "waiting" then 1 else 0
		works += if row.state == "working" then 1 else 0
	end
	if asks > 0 then
		return asks .. (if asks == 1 then " asks" else " ask")
	end
	return if works > 0 then works .. " at work" else tostring(#rows)
end

return M
