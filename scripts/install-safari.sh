#!/bin/bash
# Safari's engine for the browser tests on GitHub. The packages it needs, or its download, sometimes hang there for ten minutes and more.
# So each of the two has a time limit and says that it was the one, and from the second try on the packages come from Ubuntu itself instead
# of the nearest copy. Both together normally take half a minute, so the first try gives up early: that copy hung in three of seven runs.
packages=$(mktemp); engine=$(mktemp)
for try in 1 2 3 4; do
    limit=180; [ $try = 1 ] && limit=75
    if [ $try -gt 1 ]; then
        [ -f /etc/apt/apt-mirrors.txt ] && sudo sed -i '/azure/d' /etc/apt/apt-mirrors.txt
        # The time limit may have cut an installation in half. That one comes to its end first, or every later try fails at once.
        sudo dpkg --configure -a > /dev/null 2>&1
        sudo timeout -k 10 $limit apt-get -y --fix-broken install > /dev/null 2>&1
    fi
    if ! sudo timeout -k 10 $limit env "PATH=$PATH" npx playwright install-deps webkit > $packages 2>&1; then
        echo "The packages for Safari's engine did not come (try $try)."; tail -n 3 $packages
        continue
    fi
    timeout -k 10 120 npx playwright install webkit > $engine 2>&1 && exit 0
    echo "Safari's engine did not come (try $try)."; tail -n 3 $engine
done
exit 1
