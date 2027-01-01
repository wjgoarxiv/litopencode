--!strict
-- The half beside the shells, with work only in Tern for Windows. Tern gives every shell its pane's number, but WSL hands on
-- only what WSLENV names, and an OpenCode window that does not know its pane writes no file.

local panes = require("./panes")

if panes.wsl then
	tern.on("spawn", function(spec: any): any
		if not panes.in_wsl(spec.program) then
			return nil
		end
		local names = spec.env.WSLENV or tern.getenv("WSLENV") or ""
		if string.find(":" .. names .. ":", ":TERN_PANE[:/]") then
			return nil
		end
		spec.env.WSLENV = "TERN_PANE/u" .. (if names == "" then "" else ":" .. names)
		return spec
	end)
end
