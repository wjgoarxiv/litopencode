--!strict
-- Draws the rows of rows.luau: a heading that folds the list, and one button per chat that leads to its pane.

local SAYS = { waiting = "waits for you", failed = "failed", done = "has finished", working = "works", idle = "rests" }
local ICON = { waiting = "?", failed = "×", done = "✓" }

local RETRY_MS = 60 * 1000
local FORGET_MS = 10 * 60 * 1000

local kit = tern.kit
-- A view whose drawing broke off draws nothing any more, so each try gets a new view in a place of its own.
local view: any, place, places = nil, "", 0
local newest: any = nil
local failed, away = false, false

local function chat(parent: any, row: any)
	local button = kit.el(parent, "chat" .. row.pane, "button", {
		class = "chat " .. row.state .. (if row.here then " here" else ""),
		title = row.name .. " " .. SAYS[row.state] .. (if row.line then ": " .. row.line else "") .. (if row.stuck then " " .. row.stuck else ""),
		on = { click = function(ui)
			ui.send("chat", "go", tostring(row.pane))
		end },
	})
	kit.el(button, "mark", "span", { class = "mark", text = ICON[row.state] or "" })
	kit.el(button, "name", "span", { class = "name", text = row.name })
	local side = kit.el(button, "side", "span", { class = "side" })
	if row.context then
		kit.el(side, "context", "span", { class = "context", text = row.context, title = "The context is nearly full" })
	end
	if row.time then
		kit.el(side, "time", "span", { text = row.time })
	end
	if row.stuck then
		-- Without room for the blocked rows behind the whole line, they wrap out of sight.
		local line = kit.el(button, "line", "span", { class = "line fits" })
		kit.el(line, "main", "span", { class = "main", text = row.line })
		kit.el(line, "stuck", "span", { class = "stuck", text = row.stuck })
	elseif row.line then
		kit.el(button, "line", "span", { class = "line", text = row.line })
	end
end

local function draw(ui: any, model: any)
	view.render(ui, place, nil, function(root)
		local font = if model.font then model.font .. ", var(--mono)" else nil
		local fold = kit.el(root, "fold", "button", {
			class = if model.folded then "fold shut" else "fold",
			["--font"] = font,
			["aria-expanded"] = if model.folded then "false" else "true",
			title = if model.folded then "Show the OpenCode chats" else "Fold the OpenCode chats",
			on = { click = function(ui)
				ui.send("fold", "fold", "")
			end },
		})
		kit.el(fold, "arrow", "span", { class = "arrow", icon = "chev-r" })
		kit.el(fold, "title", "span", { class = "title", text = "LitOpenCode" })
		kit.el(fold, "sum", "span", { class = if model.asks then "sum asks" else "sum", text = model.sum })
		if model.folded then
			return
		end
		local list = kit.el(root, "chats", "div", { class = "chats", ["--font"] = font })
		for _, row in model.rows do
			chat(list, row)
		end
	end)
end

-- After a drawing that fails the list leaves, and comes back once a minute later. Tern says nothing to window.luau when it
-- drops a list, so this happens here. A second failure soon after the first one goes to Tern: it shows the error and Reload.
local function show(ui: any, model: any)
	newest = model
	if away then
		return
	end
	if not view then
		places += 1
		view, place = kit.view(), "place" .. places
		ui.el(place, "", "div")
	end
	local ok, why = pcall(draw, ui, model)
	if ok then
		return
	end
	if failed then
		error(why)
	end
	ui.remove(place)
	view, failed, away = nil, true, true
	ui.after(RETRY_MS, function(later)
		away = false
		show(later, newest)
	end)
	ui.after(FORGET_MS, function()
		failed = false
	end)
end

return {
	mount = show,
	update = show,
	event = function(ui, ev)
		if view then
			view.event(ui, ev)
		end
	end,
}
