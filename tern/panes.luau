--!strict
-- Where LitOpenCode keeps its pane files. LitOpenCode in WSL puts this plugin into Tern for Windows with a config.json that
-- names the folder there (src/cli/tern-windows.ts); everywhere else there is none, and the home folder tells.

local config: any = nil
pcall(function()
	config = tern.json.decode(tern.fs.read("config.json", 4096))
end)
local given = if type(config) == "table" and type(config.folder) == "string" then config.folder else nil

-- The home folder as Node names it for the writer.
local home = tern.getenv(if tern.runtime.os == "windows" then "USERPROFILE" else "HOME") or ""

local panes = { folder = given or home .. "/.litopencode/tern", wsl = given ~= nil and config.wsl == true }

function panes.in_wsl(program: string?): boolean
	return string.find(string.lower(program or ""), "wsl", 1, true) ~= nil
end

--- Whether to look at the folder now. A look from Windows starts a WSL that sleeps, so one of these panes must run in it.
function panes.awake(all: { any }): boolean
	for _, info in if panes.wsl then all else {} do
		if not info.exited and (panes.in_wsl(info.program) or string.sub(info.cwd or "", 1, 1) == "/") then
			return true
		end
	end
	return not panes.wsl
end

return panes
