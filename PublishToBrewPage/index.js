'use strict';
// Azure Pipelines entry point (Node20_1 / Node24 handlers); a failed publish exits 1.
require('./brewpage')
  .run()
  .then((result) => {
    if (!result) process.exitCode = 1;
  });
