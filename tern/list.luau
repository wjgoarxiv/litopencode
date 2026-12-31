--!strict
-- Draws the rows of rows.luau: a heading that folds the list, and one button per chat that leads to its pane.

local SAYS = { waiting = "waits for you", failed = "failed", done = "has finished", working = "works", idle = "rests" }
local ICON = { waiting = "?", failed = "×", done = "✓" }

local kit = tern.kit
local view = kit.view()

local function chat(parent: any, row: any)
	local button = kit.el(parent, "chat" .. row.pane, "button", {
		class = "chat " .. row.state .. (if row.here then " here" else ""),
		title = row.name .. " " .. SAYS[row.state] .. (if row.line then ": " .. row.line else ""),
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
	if row.line then
		kit.el(button, "line", "span", { class = "line", text = row.line })
	end
end

local function draw(ui: any, model: any)
	view.render(ui, "", nil, function(root)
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

return {
	mount = draw,
	update = draw,
	event = function(ui, ev)
		view.event(ui, ev)
	end,
}
