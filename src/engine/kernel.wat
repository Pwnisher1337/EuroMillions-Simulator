;; =============================================================================
;; EuroMillions + Swiss 2nd Chance 64-Bit SWAR Nibble Kernel (WebAssembly Text)
;; =============================================================================
;; Evaluates up to 12 tickets simultaneously inside 64-bit integer registers
;; (one 4-bit nibble per ticket slot, bits 0..47).
;;
;; Memory Layout (1 page = 64 KiB):
;;   0..400     ballNib64[50]   (i64)  Bit (slot*4) set for each ball 0..49
;;   400..928   starCount64[66] (i64)  Star match count (0..2) in each nibble
;;   928..1456  starTwo64[66]   (i64)  Bit (slot*4) set iff star count == 2
;;   1456..1474 matchTier[18]   (i8)   Lookup: mainMatches*3 + starMatches -> tierId
;;   1488..1504 rngState[4]     (i32)  sfc32 128-bit state [a, b, c, d]
;;   1504..2128 emHits[156]     (i32)  12 tickets * 13 EuroMillions tiers
;;   2128..2272 scHits[36]      (i32)  12 tickets * 3 Swiss 2nd Chance tiers
;;   2272..2288 out64[2]        (i64)  Last drawn EM 50-bit mask, SC 50-bit mask
;;   2288..2296 out32[2]        (i32)  Last star pair index [0..65], hitTicket [-1..11]
;;   2304..2436 starMaskLut[66] (u16)  12-bit star bitmask for pair indices 0..65
;;   2440..2536 outTkMask[12]   (i64)  Last draw random ticket 50-bit main masks
;;   2536..2584 outTkStar[12]   (i32)  Last draw random ticket star pair indices 0..65
;; =============================================================================

(module
  (memory (export "memory") 1)

  (func (export "runBatch") (param $maxDraws i32) (param $stopOnJackpot i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $c i32)
    (local $d i32)
    (local $t i32)
    (local $n i32)
    (local $picked i32)
    (local $drawsDone i32)
    (local $hitTicket i32)
    (local $starIdx i32)
    (local $nib i32)
    (local $tIdx i32)
    (local $tier i32)
    (local $bit i64)
    (local $mMask i64)
    (local $sMask i64)
    (local $em i64)
    (local $sc i64)
    (local $win i64)
    (local $scCount i64)

    ;; Load 128-bit sfc32 PRNG state
    (local.set $a (i32.load offset=1488 (i32.const 0)))
    (local.set $b (i32.load offset=1492 (i32.const 0)))
    (local.set $c (i32.load offset=1496 (i32.const 0)))
    (local.set $d (i32.load offset=1500 (i32.const 0)))
    (local.set $hitTicket (i32.const -1))

    (block $done
      (loop $drawLoop
        (br_if $done (i32.ge_s (local.get $drawsDone) (local.get $maxDraws)))

        ;; -------------------------------------------------------------------
        ;; 1. Draw 5 distinct EuroMillions main balls (0..49) via Lemire fastrange
        ;; -------------------------------------------------------------------
        (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
        (local.set $d (i32.add (local.get $d) (i32.const 1)))
        (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
        (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
        (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

        (local.set $n
          (i32.wrap_i64
            (i64.shr_u
              (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 50))
              (i64.const 32))))
        (local.set $mMask (i64.shl (i64.const 1) (i64.extend_i32_u (local.get $n))))
        (local.set $em (i64.load (i32.shl (local.get $n) (i32.const 3))))

        (local.set $picked (i32.const 1))
        (block $emPickDone
          (loop $emPickLoop
            (br_if $emPickDone (i32.ge_s (local.get $picked) (i32.const 5)))

            (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
            (local.set $d (i32.add (local.get $d) (i32.const 1)))
            (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
            (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
            (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

            (local.set $n
              (i32.wrap_i64
                (i64.shr_u
                  (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 50))
                  (i64.const 32))))
            (local.set $bit (i64.shl (i64.const 1) (i64.extend_i32_u (local.get $n))))

            (if (i64.eqz (i64.and (local.get $mMask) (local.get $bit)))
              (then
                (local.set $mMask (i64.or (local.get $mMask) (local.get $bit)))
                (local.set $em
                  (i64.add
                    (local.get $em)
                    (i64.load (i32.shl (local.get $n) (i32.const 3)))))
                (local.set $picked (i32.add (local.get $picked) (i32.const 1)))
              )
            )
            (br $emPickLoop)
          )
        )

        ;; -------------------------------------------------------------------
        ;; 2. Draw Lucky Star pair [0..65] via 66-entry L1 LUT + SWAR Win Filter
        ;; -------------------------------------------------------------------
        (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
        (local.set $d (i32.add (local.get $d) (i32.const 1)))
        (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
        (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
        (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

        (local.set $starIdx
          (i32.wrap_i64
            (i64.shr_u
              (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 66))
              (i64.const 32))))

        ;; A ticket wins EuroMillions iff (mainMatches >= 2) OR (mainMatches == 1 && starMatches == 2).
        ;; Adding 1 to a nibble iff starMatches == 2 puts bits 1 or 2 set (mask 0x6) exclusively for winners!
        (local.set $win
          (i64.and
            (i64.add
              (local.get $em)
              (i64.load offset=928 (i32.shl (local.get $starIdx) (i32.const 3))))
            (i64.const 0x0000666666666666)))

        (if (i64.ne (local.get $win) (i64.const 0))
          (then
            (local.set $scCount (i64.load offset=400 (i32.shl (local.get $starIdx) (i32.const 3))))
            (loop $emHitLoop
              ;; Scan ascending ticket index using hardware ctz
              (local.set $nib (i32.and (i32.wrap_i64 (i64.ctz (local.get $win))) (i32.const -4)))
              (local.set $tIdx (i32.shr_u (local.get $nib) (i32.const 2)))
              (local.set $tier
                (i32.load8_s offset=1456
                  (i32.add
                    (i32.mul
                      (i32.and (i32.wrap_i64 (i64.shr_u (local.get $em) (i64.extend_i32_u (local.get $nib)))) (i32.const 15))
                      (i32.const 3))
                    (i32.and (i32.wrap_i64 (i64.shr_u (local.get $scCount) (i64.extend_i32_u (local.get $nib)))) (i32.const 15)))))

              ;; Increment emHits[tIdx * 13 + tier]
              (local.set $n
                (i32.shl
                  (i32.add (i32.mul (local.get $tIdx) (i32.const 13)) (local.get $tier))
                  (i32.const 2)))
              (i32.store offset=1504
                (local.get $n)
                (i32.add (i32.load offset=1504 (local.get $n)) (i32.const 1)))

              (if (i32.and (i32.eqz (local.get $tier)) (local.get $stopOnJackpot))
                (then
                  (if (i32.eq (local.get $hitTicket) (i32.const -1))
                    (then (local.set $hitTicket (local.get $tIdx)))
                  )
                )
              )

              ;; Clear this ticket's 4-bit nibble
              (local.set $win
                (i64.and
                  (local.get $win)
                  (i64.xor
                    (i64.const -1)
                    (i64.shl (i64.const 15) (i64.extend_i32_u (local.get $nib))))))
              (br_if $emHitLoop (i64.ne (local.get $win) (i64.const 0)))
            )
          )
        )

        ;; -------------------------------------------------------------------
        ;; 3. Draw 5 distinct Swiss 2nd Chance balls (0..49)
        ;; -------------------------------------------------------------------
        (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
        (local.set $d (i32.add (local.get $d) (i32.const 1)))
        (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
        (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
        (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

        (local.set $n
          (i32.wrap_i64
            (i64.shr_u
              (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 50))
              (i64.const 32))))
        (local.set $sMask (i64.shl (i64.const 1) (i64.extend_i32_u (local.get $n))))
        (local.set $sc (i64.load (i32.shl (local.get $n) (i32.const 3))))

        (local.set $picked (i32.const 1))
        (block $scPickDone
          (loop $scPickLoop
            (br_if $scPickDone (i32.ge_s (local.get $picked) (i32.const 5)))

            (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
            (local.set $d (i32.add (local.get $d) (i32.const 1)))
            (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
            (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
            (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

            (local.set $n
              (i32.wrap_i64
                (i64.shr_u
                  (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 50))
                  (i64.const 32))))
            (local.set $bit (i64.shl (i64.const 1) (i64.extend_i32_u (local.get $n))))

            (if (i64.eqz (i64.and (local.get $sMask) (local.get $bit)))
              (then
                (local.set $sMask (i64.or (local.get $sMask) (local.get $bit)))
                (local.set $sc
                  (i64.add
                    (local.get $sc)
                    (i64.load (i32.shl (local.get $n) (i32.const 3)))))
                (local.set $picked (i32.add (local.get $picked) (i32.const 1)))
              )
            )
            (br $scPickLoop)
          )
        )

        ;; Swiss 2nd Chance wins iff matches in {3, 4, 5}. (matches + 1) & 0x4 isolates {3,4,5}!
        (local.set $win
          (i64.and
            (i64.add (local.get $sc) (i64.const 0x0000111111111111))
            (i64.const 0x0000444444444444)))

        (if (i64.ne (local.get $win) (i64.const 0))
          (then
            (loop $scHitLoop
              (local.set $nib (i32.and (i32.wrap_i64 (i64.ctz (local.get $win))) (i32.const -4)))
              (local.set $tIdx (i32.shr_u (local.get $nib) (i32.const 2)))
              (local.set $tier
                (i32.sub
                  (i32.const 5)
                  (i32.and (i32.wrap_i64 (i64.shr_u (local.get $sc) (i64.extend_i32_u (local.get $nib)))) (i32.const 15))))

              (local.set $n
                (i32.shl
                  (i32.add (i32.mul (local.get $tIdx) (i32.const 3)) (local.get $tier))
                  (i32.const 2)))
              (i32.store offset=2128
                (local.get $n)
                (i32.add (i32.load offset=2128 (local.get $n)) (i32.const 1)))

              (local.set $win (i64.and (local.get $win) (i64.sub (local.get $win) (i64.const 1))))
              (br_if $scHitLoop (i64.ne (local.get $win) (i64.const 0)))
            )
          )
        )

        (local.set $drawsDone (i32.add (local.get $drawsDone) (i32.const 1)))
        (br_if $done (i32.ne (local.get $hitTicket) (i32.const -1)))
        (br $drawLoop)
      )
    )

    ;; Persist RNG state and last draw outputs
    (i32.store offset=1488 (i32.const 0) (local.get $a))
    (i32.store offset=1492 (i32.const 0) (local.get $b))
    (i32.store offset=1496 (i32.const 0) (local.get $c))
    (i32.store offset=1500 (i32.const 0) (local.get $d))
    (i64.store offset=2272 (i32.const 0) (local.get $mMask))
    (i64.store offset=2280 (i32.const 0) (local.get $sMask))
    (i32.store offset=2288 (i32.const 0) (local.get $starIdx))
    (i32.store offset=2292 (i32.const 0) (local.get $hitTicket))

    (local.get $drawsDone)
  )

  ;; Draws fresh random tickets (`$ticketCount`, 1..12) on every draw
  (func (export "runBatchRandom") (param $maxDraws i32) (param $ticketCount i32) (param $stopOnJackpot i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $c i32)
    (local $d i32)
    (local $t i32)
    (local $n i32)
    (local $picked i32)
    (local $drawsDone i32)
    (local $hitTicket i32)
    (local $starIdx i32)
    (local $tIdx i32)
    (local $tkStarIdx i32)
    (local $emStarMask i32)
    (local $tkStarMask i32)
    (local $mMatch i32)
    (local $sMatch i32)
    (local $scMatch i32)
    (local $tier i32)
    (local $bit i64)
    (local $mMask i64)
    (local $sMask i64)
    (local $tkMask i64)

    (local.set $a (i32.load offset=1488 (i32.const 0)))
    (local.set $b (i32.load offset=1492 (i32.const 0)))
    (local.set $c (i32.load offset=1496 (i32.const 0)))
    (local.set $d (i32.load offset=1500 (i32.const 0)))
    (local.set $hitTicket (i32.const -1))

    (block $done
      (loop $drawLoop
        (br_if $done (i32.ge_s (local.get $drawsDone) (local.get $maxDraws)))

        ;; 1. Draw 5 distinct EM main balls (0..49)
        (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
        (local.set $d (i32.add (local.get $d) (i32.const 1)))
        (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
        (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
        (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

        (local.set $n
          (i32.wrap_i64
            (i64.shr_u
              (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 50))
              (i64.const 32))))
        (local.set $mMask (i64.shl (i64.const 1) (i64.extend_i32_u (local.get $n))))

        (local.set $picked (i32.const 1))
        (block $emPickDone
          (loop $emPickLoop
            (br_if $emPickDone (i32.ge_s (local.get $picked) (i32.const 5)))

            (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
            (local.set $d (i32.add (local.get $d) (i32.const 1)))
            (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
            (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
            (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

            (local.set $n
              (i32.wrap_i64
                (i64.shr_u
                  (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 50))
                  (i64.const 32))))
            (local.set $bit (i64.shl (i64.const 1) (i64.extend_i32_u (local.get $n))))

            (if (i64.eqz (i64.and (local.get $mMask) (local.get $bit)))
              (then
                (local.set $mMask (i64.or (local.get $mMask) (local.get $bit)))
                (local.set $picked (i32.add (local.get $picked) (i32.const 1)))
              )
            )
            (br $emPickLoop)
          )
        )

        ;; 2. Draw EM Lucky Star pair index (0..65)
        (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
        (local.set $d (i32.add (local.get $d) (i32.const 1)))
        (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
        (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
        (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

        (local.set $starIdx
          (i32.wrap_i64
            (i64.shr_u
              (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 66))
              (i64.const 32))))
        (local.set $emStarMask
          (i32.load16_u offset=2304 (i32.shl (local.get $starIdx) (i32.const 1))))

        ;; 3. Draw 5 distinct Swiss 2nd Chance balls (0..49)
        (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
        (local.set $d (i32.add (local.get $d) (i32.const 1)))
        (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
        (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
        (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

        (local.set $n
          (i32.wrap_i64
            (i64.shr_u
              (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 50))
              (i64.const 32))))
        (local.set $sMask (i64.shl (i64.const 1) (i64.extend_i32_u (local.get $n))))

        (local.set $picked (i32.const 1))
        (block $scPickDone
          (loop $scPickLoop
            (br_if $scPickDone (i32.ge_s (local.get $picked) (i32.const 5)))

            (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
            (local.set $d (i32.add (local.get $d) (i32.const 1)))
            (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
            (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
            (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

            (local.set $n
              (i32.wrap_i64
                (i64.shr_u
                  (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 50))
                  (i64.const 32))))
            (local.set $bit (i64.shl (i64.const 1) (i64.extend_i32_u (local.get $n))))

            (if (i64.eqz (i64.and (local.get $sMask) (local.get $bit)))
              (then
                (local.set $sMask (i64.or (local.get $sMask) (local.get $bit)))
                (local.set $picked (i32.add (local.get $picked) (i32.const 1)))
              )
            )
            (br $scPickLoop)
          )
        )

        ;; 4. Generate and score ticketCount fresh Quick Pick tickets
        (local.set $tIdx (i32.const 0))
        (block $tkDone
          (loop $tkLoop
            (br_if $tkDone (i32.ge_s (local.get $tIdx) (local.get $ticketCount)))

            ;; 4a. Ticket 5 distinct main balls (0..49)
            (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
            (local.set $d (i32.add (local.get $d) (i32.const 1)))
            (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
            (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
            (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

            (local.set $n
              (i32.wrap_i64
                (i64.shr_u
                  (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 50))
                  (i64.const 32))))
            (local.set $tkMask (i64.shl (i64.const 1) (i64.extend_i32_u (local.get $n))))

            (local.set $picked (i32.const 1))
            (block $tkPickDone
              (loop $tkPickLoop
                (br_if $tkPickDone (i32.ge_s (local.get $picked) (i32.const 5)))

                (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
                (local.set $d (i32.add (local.get $d) (i32.const 1)))
                (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
                (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
                (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

                (local.set $n
                  (i32.wrap_i64
                    (i64.shr_u
                      (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 50))
                      (i64.const 32))))
                (local.set $bit (i64.shl (i64.const 1) (i64.extend_i32_u (local.get $n))))

                (if (i64.eqz (i64.and (local.get $tkMask) (local.get $bit)))
                  (then
                    (local.set $tkMask (i64.or (local.get $tkMask) (local.get $bit)))
                    (local.set $picked (i32.add (local.get $picked) (i32.const 1)))
                  )
                )
                (br $tkPickLoop)
              )
            )

            ;; 4b. Ticket Lucky Star pair index (0..65)
            (local.set $t (i32.add (i32.add (local.get $a) (local.get $b)) (local.get $d)))
            (local.set $d (i32.add (local.get $d) (i32.const 1)))
            (local.set $a (i32.xor (local.get $b) (i32.shr_u (local.get $b) (i32.const 9))))
            (local.set $b (i32.add (local.get $c) (i32.shl (local.get $c) (i32.const 3))))
            (local.set $c (i32.add (i32.rotl (local.get $c) (i32.const 21)) (local.get $t)))

            (local.set $tkStarIdx
              (i32.wrap_i64
                (i64.shr_u
                  (i64.mul (i64.extend_i32_u (local.get $t)) (i64.const 66))
                  (i64.const 32))))
            (local.set $tkStarMask
              (i32.load16_u offset=2304 (i32.shl (local.get $tkStarIdx) (i32.const 1))))

            ;; Persist ticket for final-draw UI display
            (i64.store offset=2440
              (i32.shl (local.get $tIdx) (i32.const 3))
              (local.get $tkMask))
            (i32.store offset=2536
              (i32.shl (local.get $tIdx) (i32.const 2))
              (local.get $tkStarIdx))

            ;; 4c. Score EuroMillions match
            (local.set $mMatch
              (i32.wrap_i64
                (i64.popcnt (i64.and (local.get $mMask) (local.get $tkMask)))))
            (local.set $sMatch
              (i32.popcnt (i32.and (local.get $emStarMask) (local.get $tkStarMask))))
            (local.set $tier
              (i32.load8_s offset=1456
                (i32.add (i32.mul (local.get $mMatch) (i32.const 3)) (local.get $sMatch))))

            (if (i32.ge_s (local.get $tier) (i32.const 0))
              (then
                (local.set $n
                  (i32.shl
                    (i32.add (i32.mul (local.get $tIdx) (i32.const 13)) (local.get $tier))
                    (i32.const 2)))
                (i32.store offset=1504
                  (local.get $n)
                  (i32.add (i32.load offset=1504 (local.get $n)) (i32.const 1)))
                (if (i32.and (i32.eqz (local.get $tier)) (i32.ne (local.get $stopOnJackpot) (i32.const 0)))
                  (then
                    (if (i32.eq (local.get $hitTicket) (i32.const -1))
                      (then (local.set $hitTicket (local.get $tIdx)))
                    )
                  )
                )
              )
            )

            ;; 4d. Score Swiss 2nd Chance match
            (local.set $scMatch
              (i32.wrap_i64
                (i64.popcnt (i64.and (local.get $sMask) (local.get $tkMask)))))
            (if (i32.ge_s (local.get $scMatch) (i32.const 3))
              (then
                (local.set $n
                  (i32.shl
                    (i32.add
                      (i32.mul (local.get $tIdx) (i32.const 3))
                      (i32.sub (i32.const 5) (local.get $scMatch)))
                    (i32.const 2)))
                (i32.store offset=2128
                  (local.get $n)
                  (i32.add (i32.load offset=2128 (local.get $n)) (i32.const 1)))
              )
            )

            (local.set $tIdx (i32.add (local.get $tIdx) (i32.const 1)))
            (br $tkLoop)
          )
        )

        (local.set $drawsDone (i32.add (local.get $drawsDone) (i32.const 1)))
        (br_if $done (i32.ne (local.get $hitTicket) (i32.const -1)))
        (br $drawLoop)
      )
    )

    ;; Persist RNG state and last draw outputs
    (i32.store offset=1488 (i32.const 0) (local.get $a))
    (i32.store offset=1492 (i32.const 0) (local.get $b))
    (i32.store offset=1496 (i32.const 0) (local.get $c))
    (i32.store offset=1500 (i32.const 0) (local.get $d))
    (i64.store offset=2272 (i32.const 0) (local.get $mMask))
    (i64.store offset=2280 (i32.const 0) (local.get $sMask))
    (i32.store offset=2288 (i32.const 0) (local.get $starIdx))
    (i32.store offset=2292 (i32.const 0) (local.get $hitTicket))

    (local.get $drawsDone)
  )
)
