#!/bin/bash
# Safari's engine for the browser tests on GitHub. Its download, or the packages it needs, sometimes hangs there for
# ten minutes and more. So each try has a time limit, and there are three.
for try in 1 2 3; do
    sudo timeout -k 10 150 env "PATH=$PATH" npx playwright install-deps webkit > /dev/null 2>&1 \
        && timeout -k 10 150 npx playwright install webkit > /dev/null && exit 0
    echo "Safari's engine did not come (try $try)."
    sudo dpkg --configure -a > /dev/null 2>&1
done
exit 1
