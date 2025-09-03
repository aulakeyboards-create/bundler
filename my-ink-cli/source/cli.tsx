#!/usr/bin/env node
import 'dotenv/config';
import React from 'react';
import {render} from 'ink';
import meow from 'meow';
import App from './app.js';

meow(
	`
	Usage
	  $ inky-bundler

	Examples
	  $ inky-bundler
`,
	{
		importMeta: import.meta,
	},
);

render(<App />);
