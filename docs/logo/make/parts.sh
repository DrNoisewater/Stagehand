P='&n=1600&rx=.72&rz=.1&cy=.05&h=3.75&hx=.02&hy=-.64'; Q='&small=1&n=1600&rx=.6&rz=.1&cy=.08&h=3.6&hx=.04&hy=-.68'
f(){ node serve.js parts.html $1 1600 1600 "?w=note$2&$3" | grep -E 'JOINTS|ERR' | sed 's/JOINTS //' > $1.json; }
A='"thumbIn":[-26,-8,0],"thumb":[6,10,0],"index":[2,8,6],"middle":[8,12,8],"ring":[14,16,10],"pinky":[20,18,10]'; D='"thumbIn":[-22,-8,0],"thumb":[12,18,10],"index":[-6,24,22],"middle":[2,28,24],"ring":[8,32,24],"pinky":[14,34,24]'
f ghoul "$P" "fat=1.2&pose={$A}&o={\"ts\":1.24,\"ty\":0.72,\"tx\":-0.03,\"studA\":0.35}" & f devil "$P" "fat=1.6&pose={$D}&o={\"ts\":1.14,\"ty\":0.69,\"tx\":-0.17,\"studA\":0.35}" &
f god "$P" "fat=2.4&pose={$A}&o={\"ts\":1.2,\"ty\":0.72,\"tx\":-0.03,\"studR\":0.05,\"gem\":1,\"studN\":10,\"bw\":0.24}" & wait
f ghoul_s "$Q" "fat=3&pose={$A}&o={\"ts\":1.32,\"ty\":0.76,\"tx\":0.0}" & f devil_s "$Q" "fat=4&pose={$D}&o={\"ts\":1.18,\"ty\":0.62,\"tx\":-0.10,\"hay\":0.17}" & f god_s "$Q" "fat=4.4&pose={$A}&o={\"ts\":1.32,\"ty\":0.76,\"tx\":0.0,\"gem\":1}" & wait
