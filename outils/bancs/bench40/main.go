package main

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/netip"
	"os"
	"runtime"
	"sync"
	"syscall"
	"time"

	"gvisor.dev/gvisor/pkg/buffer"
	"gvisor.dev/gvisor/pkg/tcpip"
	"gvisor.dev/gvisor/pkg/tcpip/adapters/gonet"
	"gvisor.dev/gvisor/pkg/tcpip/header"
	"gvisor.dev/gvisor/pkg/tcpip/link/channel"
	"gvisor.dev/gvisor/pkg/tcpip/network/ipv4"
	"gvisor.dev/gvisor/pkg/tcpip/stack"
	"gvisor.dev/gvisor/pkg/tcpip/transport/tcp"
)

func newStack(mtu uint32, addr string, mac string) (*stack.Stack, *channel.Endpoint) {
	s := stack.New(stack.Options{
		NetworkProtocols:   []stack.NetworkProtocolFactory{ipv4.NewProtocol},
		TransportProtocols: []stack.TransportProtocolFactory{tcp.NewProtocol},
	})
	ep := channel.New(4096, mtu, tcpip.LinkAddress(mac))
	ep.LinkEPCapabilities = 0 // pas d'offload : comme un TAP sans vnet_hdr
	if err := s.CreateNIC(1, ep); err != nil {
		panic(err)
	}
	a := net.ParseIP(addr).To4()
	pa := tcpip.ProtocolAddress{Protocol: ipv4.ProtocolNumber, AddressWithPrefix: netip.PrefixFrom(tcpip.AddrFromSlice(a), 24)}
	if err := s.AddProtocolAddress(1, pa, stack.AddressProperties{}); err != nil {
		panic(err)
	}
	s.SetRouteTable([]tcpip.Route{{Destination: header.IPv4EmptySubnet, NIC: 1}})
	return s, ep
}

func cpu() time.Duration {
	var r syscall.Rusage
	syscall.Getrusage(syscall.RUSAGE_SELF, &r)
	return time.Duration(r.Utime.Nano() + r.Stime.Nano())
}

// pump copie les paquets sortants d'un endpoint vers l'entrée de l'autre (copie réelle des octets).
func pump(ctx context.Context, from, to *channel.Endpoint, wg *sync.WaitGroup) {
	defer wg.Done()
	for {
		pkt := from.ReadContext(ctx)
		if pkt == nil {
			return
		}
		v := pkt.ToView()
		b := v.AsSlice()
		nb := buffer.MakeWithData(append([]byte(nil), b...))
		p := stack.NewPacketBuffer(stack.PacketBufferOptions{Payload: nb})
		to.InjectInbound(ipv4.ProtocolNumber, p)
		p.DecRef()
		v.Release()
		pkt.DecRef()
	}
}

func main() {
	total := int64(2 << 30)
	if len(os.Args) > 1 {
		fmt.Sscan(os.Args[1], &total)
	}
	mtu := uint32(1500)
	if len(os.Args) > 2 {
		var m int
		fmt.Sscan(os.Args[2], &m)
		mtu = uint32(m)
	}
	sa, ea := newStack(mtu, "10.0.0.1", "\x02\x00\x00\x00\x00\x01")
	sb, eb := newStack(mtu, "10.0.0.2", "\x02\x00\x00\x00\x00\x02")
	for _, s := range []*stack.Stack{sa, sb} {
		var o tcpip.TCPReceiveBufferSizeRangeOption
		s.SetTransportProtocolOption(tcp.ProtocolNumber, &o)
		_ = o
		sack := tcpip.TCPSACKEnabled(true)
		s.SetTransportProtocolOption(tcp.ProtocolNumber, &sack)
	}
	// ARP absent : table de voisins statique
	sa.AddStaticNeighbor(1, ipv4.ProtocolNumber, tcpip.AddrFromSlice(net.ParseIP("10.0.0.2").To4()), "\x02\x00\x00\x00\x00\x02")
	sb.AddStaticNeighbor(1, ipv4.ProtocolNumber, tcpip.AddrFromSlice(net.ParseIP("10.0.0.1").To4()), "\x02\x00\x00\x00\x00\x01")
	ctx, cancel := context.WithCancel(context.Background())
	var wg sync.WaitGroup
	wg.Add(2)
	go pump(ctx, ea, eb, &wg)
	go pump(ctx, eb, ea, &wg)

	l, err := gonet.ListenTCP(sb, tcpip.FullAddress{NIC: 1, Port: 5001}, ipv4.ProtocolNumber)
	if err != nil {
		panic(err)
	}
	done := make(chan int64)
	go func() {
		c, _ := l.Accept()
		n, _ := io.Copy(io.Discard, c)
		done <- n
	}()
	c, err := gonet.DialTCP(sa, tcpip.FullAddress{NIC: 1, Addr: tcpip.AddrFromSlice(net.ParseIP("10.0.0.2").To4()), Port: 5001}, ipv4.ProtocolNumber)
	if err != nil {
		panic(err)
	}
	buf := make([]byte, 64<<10)
	c0 := cpu()
	t0 := time.Now()
	var sent int64
	for sent < total {
		n, err := c.Write(buf)
		if err != nil {
			panic(err)
		}
		sent += int64(n)
	}
	c.Close()
	got := <-done
	el := time.Since(t0)
	cp := cpu() - c0
	cancel()
	fmt.Printf("gomaxprocs=%d mtu=%d octets=%d duree=%.2fs debit=%.2f Gbit/s cpu_total=%.2fs (%.2f coeurs) cpu_par_Gio=%.2fs\n",
		runtime.GOMAXPROCS(0), mtu, got, el.Seconds(), float64(got)*8/el.Seconds()/1e9, cp.Seconds(), cp.Seconds()/el.Seconds(), cp.Seconds()/(float64(got)/(1<<30)))
}
