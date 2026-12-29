-- Clicks through the app as a person does and says what each page reads.
on texts()
	tell application "System Events" to tell (first process whose name contains "ndstate")
		set found to {}
		repeat with one in (entire contents of window 1)
			try
				if role of one is in {"AXStaticText", "AXButton", "AXHeading", "AXTextField", "AXCheckBox"} then
					set said to ""
					try
						set said to value of one as text
					end try
					if said is "" or said is "missing value" then set said to (description of one as text) & " / " & (name of one as text)
					set end of found to (role of one) & ": " & said
				end if
			end try
		end repeat
	end tell
	set AppleScript's text item delimiters to linefeed
	return found as text
end texts

on press(word)
	tell application "System Events" to tell (first process whose name contains "ndstate")
		set frontmost to true
		repeat with one in (entire contents of window 1)
			try
				if role of one is "AXButton" then
					set said to (name of one as text) & (description of one as text) & (title of one as text)
					if said contains word then
						click one
						return "pressed " & word
					end if
				end if
			end try
		end repeat
	end tell
	return "NOT FOUND " & word
end press

on look(word, seconds)
	delay seconds
	do shell script "screencapture -x shots/" & word & ".png"
	log "=== " & word
	log my texts()
end look

my look("1-start", 1)
log my press("Save this computer")
my look("2-save-looking", 3)
my look("3-save-ready", 60)
log my press("Save")
my look("4-saved", 40)
log my press("Back")
my look("5-back", 3)
log my press("Manage this computer")
my look("6-manage", 60)
log my press("Back")
delay 3
log my press("Set up this computer")
my look("7-set-up", 5)
