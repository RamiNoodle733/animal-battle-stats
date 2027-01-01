#!/bin/bash
# A fresh database for the proofs on GitHub: 127.0.0.1:27017, replica set "rs", container "own-rounds". On January 1, 2027 it fell over once
# right at its start, and the whole group was red for it. So it gets three tries, and it says why it fell.
alive() { [ -n "$(docker ps -q -f name=own-rounds)" ]; }
ask() { docker exec own-rounds mongosh --quiet --eval "$1" > /dev/null 2>&1; }
for try in 1 2 3; do
    docker rm -f own-rounds > /dev/null 2>&1
    docker run -d --name own-rounds -p 127.0.0.1:27017:27017 mongo:8 --replSet rs --bind_ip_all > /dev/null
    for second in $(seq 30); do ask 'db.adminCommand({ping:1})' && break; alive || break; sleep 1; done
    ask 'rs.initiate({_id:"rs",members:[{_id:0,host:"127.0.0.1:27017"}]})'
    for second in $(seq 30); do ask 'quit(db.hello().isWritablePrimary ? 0 : 1)' && exit 0; alive || break; sleep 1; done
    echo "The test database fell over (try $try)."; docker logs own-rounds 2>&1 | grep -vE '"s":"(I|D[0-9])"' | tail -n 6 | cut -c1-400
done
exit 1
