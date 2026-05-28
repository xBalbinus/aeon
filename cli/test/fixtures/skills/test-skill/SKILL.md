---
name: Test Skill
description: Fixture skill for CLI integration tests — should never be enabled in production
var: ""
tags: [test]
---

This skill exists only to give the CLI integration tests a real skill directory
to point at. Its body is never sent to a real model.
